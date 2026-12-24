/* 教材自製範例（build ID：B11）。Ch8 的每一種通訊物件各一段。 */
#include <string.h>
#include <zephyr/kernel.h>
#include <zephyr/sys/printk.h>

#define STACK 768

/* 三個可重複使用的執行緒。數字越小越優先；main 是 0。 */
K_THREAD_STACK_DEFINE(low_stack, STACK);
K_THREAD_STACK_DEFINE(mid_stack, STACK);
K_THREAD_STACK_DEFINE(high_stack, STACK);
struct k_thread t_low, t_mid, t_high;

static void start_low(k_thread_entry_t fn, int prio)
{
	k_thread_create(&t_low, low_stack, STACK, fn, NULL, NULL, NULL, prio, 0, K_NO_WAIT);
}

static void start_mid(k_thread_entry_t fn, int prio)
{
	k_thread_create(&t_mid, mid_stack, STACK, fn, NULL, NULL, NULL, prio, 0, K_NO_WAIT);
}

static void start_high(k_thread_entry_t fn, int prio)
{
	k_thread_create(&t_high, high_stack, STACK, fn, NULL, NULL, NULL, prio, 0, K_NO_WAIT);
}

/* 做 ms 毫秒的「自己的工作」。切成 1 ms 一段，被插隊的時間幾乎不算在內。 */
static void work_ms(int ms)
{
	for (int i = 0; i < ms; i++) {
		k_busy_wait(1000);
	}
}

/* 第 1 回：semaphore 的計數和上限 */
K_SEM_DEFINE(ipc_sem, 0, 2);
volatile int sem_waiter_ret;

static void sem_waiter(void *p1, void *p2, void *p3)
{
	sem_waiter_ret = k_sem_take(&ipc_sem, K_FOREVER);
}

void ipc_sem_demo(void)
{
	k_sem_give(&ipc_sem);
	k_sem_give(&ipc_sem);
	k_sem_give(&ipc_sem);
	unsigned int count = k_sem_count_get(&ipc_sem);
	int a = k_sem_take(&ipc_sem, K_NO_WAIT);
	int b = k_sem_take(&ipc_sem, K_NO_WAIT);
	int c = k_sem_take(&ipc_sem, K_NO_WAIT);

	printk("sem: count=%u take=%d,%d,%d\n", count, a, b, c);

	start_mid(sem_waiter, 5);
	k_msleep(10);
	k_sem_reset(&ipc_sem);
	k_thread_join(&t_mid, K_FOREVER);
	printk("sem_reset: waiter=%d count=%u\n", sem_waiter_ret, k_sem_count_get(&ipc_sem));
}

/* 第 2 回：mutex 有主人 */
K_MUTEX_DEFINE(own_mutex);
volatile int other_unlock_ret;

static void other_entry(void *p1, void *p2, void *p3)
{
	other_unlock_ret = k_mutex_unlock(&own_mutex);
	k_mutex_lock(&own_mutex, K_FOREVER);
	k_mutex_unlock(&own_mutex);
}

void ipc_mutex_demo(void)
{
	k_mutex_lock(&own_mutex, K_FOREVER);
	k_mutex_lock(&own_mutex, K_FOREVER);
	uint32_t twice = own_mutex.lock_count;

	start_mid(other_entry, 5);
	k_msleep(10);
	k_mutex_unlock(&own_mutex);
	bool still_mine = own_mutex.owner == k_current_get();

	k_mutex_unlock(&own_mutex);
	bool handed = own_mutex.owner == &t_mid;

	printk("mutex: count=%u other_unlock=%d still_mine=%d handed_to_waiter=%d\n",
	       twice, other_unlock_ret, still_mine, handed);
	k_thread_join(&t_mid, K_FOREVER);
}

/* 第 3 回：同一段情節，分別用 semaphore 和 mutex 當鎖 */
K_MUTEX_DEFINE(pi_mutex);
K_SEM_DEFINE(pi_sem, 1, 1);
volatile bool pi_use_mutex;
volatile char pi_order[3];
volatile uint32_t pi_order_len;
volatile uint32_t pi_wait_ms;
volatile int pi_low_prio_seen;

static void pi_take(void)
{
	if (pi_use_mutex) {
		k_mutex_lock(&pi_mutex, K_FOREVER);
	} else {
		k_sem_take(&pi_sem, K_FOREVER);
	}
}

static void pi_give(void)
{
	if (pi_use_mutex) {
		k_mutex_unlock(&pi_mutex);
	} else {
		k_sem_give(&pi_sem);
	}
}

static void pi_low_entry(void *p1, void *p2, void *p3)
{
	pi_take();
	work_ms(50);
	pi_give();
}

static void pi_mid_entry(void *p1, void *p2, void *p3)
{
	work_ms(100);
	pi_order[pi_order_len++] = 'M';
}

static void pi_high_entry(void *p1, void *p2, void *p3)
{
	int64_t t0 = k_uptime_get();

	pi_take();
	pi_wait_ms = (uint32_t)(k_uptime_get() - t0);
	pi_order[pi_order_len++] = 'H';
	pi_give();
}

void ipc_pi_demo(bool use_mutex)
{
	pi_use_mutex = use_mutex;
	pi_order_len = 0;
	start_low(pi_low_entry, 8);
	k_msleep(10);
	start_high(pi_high_entry, 4);
	start_mid(pi_mid_entry, 6);
	k_msleep(10);
	pi_low_prio_seen = k_thread_priority_get(&t_low);
	k_thread_join(&t_high, K_FOREVER);
	k_thread_join(&t_mid, K_FOREVER);
	k_thread_join(&t_low, K_FOREVER);
	printk("pi_%s: low_prio=%d order=%c%c high_waited=%ums\n", use_mutex ? "mutex" : "sem",
	       pi_low_prio_seen, pi_order[0], pi_order[1], pi_wait_ms);
}

/* 第 4 回：low 同時拿兩把鎖，放掉一把之後優先級降到哪裡 */
K_MUTEX_DEFINE(mutex_a);
K_MUTEX_DEFINE(mutex_b);
volatile int prio_both, prio_after_a, prio_after_b;

static void two_low_entry(void *p1, void *p2, void *p3)
{
	k_mutex_lock(&mutex_a, K_FOREVER);
	k_mutex_lock(&mutex_b, K_FOREVER);
	work_ms(50);
	prio_both = k_thread_priority_get(k_current_get());
	k_mutex_unlock(&mutex_a);
	prio_after_a = k_thread_priority_get(k_current_get());
	k_mutex_unlock(&mutex_b);
	prio_after_b = k_thread_priority_get(k_current_get());
}

static void lock_a_entry(void *p1, void *p2, void *p3)
{
	k_mutex_lock(&mutex_a, K_FOREVER);
	k_mutex_unlock(&mutex_a);
}

static void lock_b_entry(void *p1, void *p2, void *p3)
{
	k_mutex_lock(&mutex_b, K_FOREVER);
	k_mutex_unlock(&mutex_b);
}

void ipc_pi_two_demo(void)
{
	start_low(two_low_entry, 8);
	k_msleep(5);
	start_mid(lock_b_entry, 6); /* 先讓 mid 排進 b 的隊伍 */
	k_msleep(10);
	start_high(lock_a_entry, 4);
	k_thread_join(&t_low, K_FOREVER);
	k_thread_join(&t_high, K_FOREVER);
	k_thread_join(&t_mid, K_FOREVER);
	printk("pi_two: both=%d after_a=%d after_b=%d\n", prio_both, prio_after_a, prio_after_b);
}

/* 第 4 回：high 只肯等 20 ms */
volatile int to_ret, to_before, to_after;

static void to_low_entry(void *p1, void *p2, void *p3)
{
	k_mutex_lock(&mutex_a, K_FOREVER);
	work_ms(100);
	k_mutex_unlock(&mutex_a);
}

static void to_high_entry(void *p1, void *p2, void *p3)
{
	to_ret = k_mutex_lock(&mutex_a, K_MSEC(20));
}

void ipc_pi_timeout_demo(void)
{
	start_low(to_low_entry, 8);
	k_msleep(5);
	start_high(to_high_entry, 4);
	k_msleep(10);
	to_before = k_thread_priority_get(&t_low);
	k_msleep(40);
	to_after = k_thread_priority_get(&t_low);
	k_thread_join(&t_low, K_FOREVER);
	k_thread_join(&t_high, K_FOREVER);
	printk("pi_timeout: ret=%d low_prio=%d then %d\n", to_ret, to_before, to_after);
}

/* 第 5 回：condition variable */
K_MUTEX_DEFINE(cv_mutex);
K_CONDVAR_DEFINE(cv);
volatile int cv_ready;
volatile int cv_done;

static void cv_waiter(void *p1, void *p2, void *p3)
{
	k_mutex_lock(&cv_mutex, K_FOREVER);
	while (!cv_ready) {
		k_condvar_wait(&cv, &cv_mutex, K_FOREVER);
	}
	cv_done++;
	k_mutex_unlock(&cv_mutex);
}

void ipc_condvar_demo(void)
{
	start_mid(cv_waiter, 5);
	start_low(cv_waiter, 6);
	k_msleep(10);
	bool unlocked = cv_mutex.owner == NULL;

	k_mutex_lock(&cv_mutex, K_FOREVER);
	cv_ready = 1;
	int woken = k_condvar_broadcast(&cv);

	k_mutex_unlock(&cv_mutex);
	k_thread_join(&t_mid, K_FOREVER);
	if (k_thread_join(&t_low, K_MSEC(50)) != 0) {
		k_thread_abort(&t_low); /* 沒被叫醒的人（「動手改」會用到） */
	}
	printk("condvar: unlocked_while_waiting=%d woken=%d done=%d\n", unlocked, woken, cv_done);

	/* 沒有人在等時 signal，之後才去等 */
	k_mutex_lock(&cv_mutex, K_FOREVER);
	k_condvar_signal(&cv);
	int ret = k_condvar_wait(&cv, &cv_mutex, K_MSEC(20));
	bool mine = cv_mutex.owner == k_current_get();

	k_mutex_unlock(&cv_mutex);
	printk("condvar_early_signal: ret=%d owner_is_me=%d\n", ret, mine);
}

/* 第 6 回：event 的 32 個位元 */
K_EVENT_DEFINE(ipc_event);
volatile uint32_t any_got, all_got;

static void any_entry(void *p1, void *p2, void *p3)
{
	any_got = k_event_wait(&ipc_event, 0x3, false, K_FOREVER);
}

static void all_entry(void *p1, void *p2, void *p3)
{
	all_got = k_event_wait_all(&ipc_event, 0x3, false, K_FOREVER);
}

void ipc_event_demo(void)
{
	start_mid(any_entry, 5);
	start_low(all_entry, 6);
	k_msleep(10);
	k_event_post(&ipc_event, 0x1);
	k_msleep(10);
	uint32_t any1 = any_got, all1 = all_got;

	k_event_post(&ipc_event, 0x2);
	k_thread_join(&t_mid, K_FOREVER);
	k_thread_join(&t_low, K_FOREVER);
	printk("event: after_1 any=0x%x all=0x%x after_2 all=0x%x left=0x%x\n",
	       any1, all1, all_got, ipc_event.events);

	uint32_t got = k_event_wait(&ipc_event, 0x1, true, K_MSEC(10));

	printk("event_reset: got=0x%x left=0x%x\n", got, ipc_event.events);
}

/* 第 7 回：FIFO 和 LIFO 串的是使用者自己的資料 */
struct item {
	void *reserved; /* 佇列拿來放「下一個是誰」 */
	char name;
};
struct item item_a = {.name = 'A'}, item_b = {.name = 'B'}, item_c = {.name = 'C'};
struct item item_d = {.name = 'D'};
K_FIFO_DEFINE(ipc_fifo);
K_LIFO_DEFINE(ipc_lifo);
volatile char fifo_waiter_got;

static void fifo_waiter(void *p1, void *p2, void *p3)
{
	struct item *it = k_fifo_get(&ipc_fifo, K_FOREVER);

	fifo_waiter_got = it->name;
}

void ipc_queue_demo(void)
{
	char f[4] = {0}, l[4] = {0};

	k_fifo_put(&ipc_fifo, &item_a);
	k_fifo_put(&ipc_fifo, &item_b);
	k_fifo_put(&ipc_fifo, &item_c);
	bool a_to_b = item_a.reserved == &item_b;

	for (int i = 0; i < 3; i++) {
		f[i] = ((struct item *)k_fifo_get(&ipc_fifo, K_NO_WAIT))->name;
	}
	k_lifo_put(&ipc_lifo, &item_a);
	k_lifo_put(&ipc_lifo, &item_b);
	k_lifo_put(&ipc_lifo, &item_c);
	for (int i = 0; i < 3; i++) {
		l[i] = ((struct item *)k_lifo_get(&ipc_lifo, K_NO_WAIT))->name;
	}
	printk("queue: fifo=%s lifo=%s a_next_is_b=%d\n", f, l, a_to_b);

	start_mid(fifo_waiter, 5);
	k_msleep(10);
	k_fifo_put(&ipc_fifo, &item_d);
	bool empty = k_fifo_is_empty(&ipc_fifo);

	k_thread_join(&t_mid, K_FOREVER);
	printk("queue_handoff: list_empty_after_put=%d waiter_got=%c\n", empty, fifo_waiter_got);
}

/* 第 8 回：message queue 的環形緩衝區，3 格、每格 4 B */
K_MSGQ_DEFINE(ipc_msgq, sizeof(uint32_t), 3, 4);
volatile int msgq_sender_ret = 1;
volatile uint32_t msgq_rx;

static void msgq_sender(void *p1, void *p2, void *p3)
{
	uint32_t v = 0x55;

	msgq_sender_ret = k_msgq_put(&ipc_msgq, &v, K_FOREVER);
}

static void msgq_receiver(void *p1, void *p2, void *p3)
{
	uint32_t v = 0;

	k_msgq_get(&ipc_msgq, &v, K_FOREVER);
	msgq_rx = v;
}

static uint32_t msgq_take(void)
{
	uint32_t v = 0;

	k_msgq_get(&ipc_msgq, &v, K_NO_WAIT);
	return v;
}

void ipc_msgq_demo(void)
{
	uint32_t v;
	int full;

	for (v = 0x11; v <= 0x33; v += 0x11) {
		k_msgq_put(&ipc_msgq, &v, K_NO_WAIT);
	}
	v = 0x44;
	full = k_msgq_put(&ipc_msgq, &v, K_NO_WAIT);
	uint32_t first = msgq_take();

	k_msgq_put(&ipc_msgq, &v, K_NO_WAIT); /* 繞回第 0 格 */
	printk("msgq: full_put=%d first=0x%x used=%u\n", full, first,
	       k_msgq_num_used_get(&ipc_msgq));

	/* 滿的時候，送的人等 */
	start_mid(msgq_sender, 5);
	k_msleep(10);
	uint32_t a = msgq_take();

	k_thread_join(&t_mid, K_FOREVER);
	uint32_t used = k_msgq_num_used_get(&ipc_msgq);
	uint32_t b = msgq_take(), c = msgq_take(), d = msgq_take();

	printk("msgq_full: got=0x%x sender=%d used=%u rest=0x%x,0x%x,0x%x\n", a,
	       msgq_sender_ret, used, b, c, d);

	/* 空的時候，收的人等 */
	start_mid(msgq_receiver, 5);
	k_msleep(10);
	v = 0x66;
	k_msgq_put(&ipc_msgq, &v, K_NO_WAIT);
	used = k_msgq_num_used_get(&ipc_msgq);
	k_thread_join(&t_mid, K_FOREVER);
	printk("msgq_empty: used_after_put=%u receiver=0x%x\n", used, msgq_rx);
}

/* 第 9 回：pipe 傳的是位元組流 */
K_PIPE_DEFINE(ipc_pipe, 8, 4);
volatile int pipe_w_ret, pipe_r_ret;
char pipe_rbuf[8];

static void pipe_writer(void *p1, void *p2, void *p3)
{
	pipe_w_ret = k_pipe_write(&ipc_pipe, (const uint8_t *)"ABCDEFGHIJKL", 12, K_FOREVER);
}

static void pipe_reader(void *p1, void *p2, void *p3)
{
	pipe_r_ret = k_pipe_read(&ipc_pipe, (uint8_t *)pipe_rbuf, 6, K_FOREVER);
}

void ipc_pipe_demo(void)
{
	char x[6] = {0}, y[8] = {0};

	start_mid(pipe_writer, 5);
	k_msleep(10);
	int w_before = pipe_w_ret;
	int r1 = k_pipe_read(&ipc_pipe, (uint8_t *)x, 5, K_NO_WAIT);

	k_thread_join(&t_mid, K_FOREVER);
	int r2 = k_pipe_read(&ipc_pipe, (uint8_t *)y, 7, K_NO_WAIT);

	printk("pipe: writer_before=%d read=%d:%s writer=%d read=%d:%s\n", w_before, r1, x,
	       pipe_w_ret, r2, y);

	start_mid(pipe_reader, 5);
	k_msleep(10);
	k_pipe_write(&ipc_pipe, (const uint8_t *)"xyz", 3, K_NO_WAIT);
	int after3 = pipe_r_ret;

	k_pipe_write(&ipc_pipe, (const uint8_t *)"uvw", 3, K_NO_WAIT);
	k_thread_join(&t_mid, K_FOREVER);
	printk("pipe_direct: reader_after_3=%d reader=%d:%s\n", after3, pipe_r_ret, pipe_rbuf);
}

/* 第 10 回：mailbox，收的人先拿到描述，再決定何時拿資料 */
K_MBOX_DEFINE(ipc_mbox);
char mbox_out[8];
volatile uint32_t mbox_info_seen;

static void mbox_receiver(void *p1, void *p2, void *p3)
{
	struct k_mbox_msg rx = {.info = 99, .size = sizeof(mbox_out), .rx_source_thread = K_ANY};

	k_mbox_get(&ipc_mbox, &rx, NULL, K_FOREVER);
	mbox_info_seen = rx.info;
	k_msleep(30);
	k_mbox_data_get(&rx, mbox_out);
}

void ipc_mbox_demo(void)
{
	static char text[] = "hello";
	struct k_mbox_msg tx = {.info = 7, .size = sizeof(text), .tx_data = text,
				.tx_target_thread = K_ANY};

	start_mid(mbox_receiver, 5);
	k_msleep(10);
	int64_t t0 = k_uptime_get();
	int ret = k_mbox_put(&ipc_mbox, &tx, K_FOREVER);
	uint32_t waited = (uint32_t)(k_uptime_get() - t0);

	k_thread_join(&t_mid, K_FOREVER);
	printk("mbox: ret=%d waited=%ums rx_info=%u tx_info=%u tx_size=%u data=%s\n", ret, waited,
	       mbox_info_seen, tx.info, (unsigned int)tx.size, mbox_out);
}

int main(void)
{
	ipc_sem_demo();
	ipc_mutex_demo();
	ipc_pi_demo(false);
	ipc_pi_demo(true);
	ipc_pi_two_demo();
	ipc_pi_timeout_demo();
	ipc_condvar_demo();
	ipc_event_demo();
	ipc_queue_demo();
	ipc_msgq_demo();
	ipc_pipe_demo();
	ipc_mbox_demo();
	printk("ipc done\n");
	return 0;
}
