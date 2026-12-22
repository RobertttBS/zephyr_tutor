/* 教材自製範例（build ID：B10）。每一段對應一個現成 sample 看不到的情況。 */
#include <zephyr/kernel.h>
#include <zephyr/sys/printk.h>

#define STACK 512

/* Ch5 第 2 回：上鎖的 main 擋下 cooperative 執行緒 */
volatile uint32_t coop_ran;

static void coop_entry(void *p1, void *p2, void *p3)
{
	coop_ran = 1;
}
K_THREAD_DEFINE(coop, STACK, coop_entry, NULL, NULL, NULL, K_PRIO_COOP(2), 0, K_TICKS_FOREVER);

void lab_sched_lock(void)
{
	k_sched_lock();
	k_thread_start(coop);
	uint32_t locked = coop_ran;

	k_sched_unlock();
	printk("sched_lock: locked=%u unlocked=%u\n", locked, coop_ran);
}

/* Ch6 第 6 回：從 ISR 送出 work */
volatile uint32_t isr_ipsr, work_ipsr;
volatile int submit_ret;

void lab_work_handler(struct k_work *work)
{
	work_ipsr = __get_IPSR();
}
K_WORK_DEFINE(lab_work, lab_work_handler);

void lab_timer_isr(struct k_timer *timer)
{
	isr_ipsr = __get_IPSR();
	submit_ret = k_work_submit(&lab_work);
}
K_TIMER_DEFINE(lab_timer, lab_timer_isr, NULL);

void lab_isr_work(void)
{
	k_timer_start(&lab_timer, K_MSEC(20), K_NO_WAIT);
	k_msleep(50);
	printk("isr_work: isr_ipsr=%u work_ipsr=%u ret=%d\n", isr_ipsr, work_ipsr, submit_ret);
}

/* Ch7：兩個優先級不同的執行緒等同一個 semaphore，low 先等 */
K_SEM_DEFINE(lab_sem, 0, 2);
volatile char wake_order[3];
volatile int wake_ret[3];
volatile uint32_t wake_count;

static void waiter_entry(void *name, void *p2, void *p3)
{
	int ret = k_sem_take(&lab_sem, K_FOREVER);

	wake_ret[wake_count] = ret;
	wake_order[wake_count++] = (char)(uintptr_t)name;
}
K_THREAD_DEFINE(wait_low, STACK, waiter_entry, (void *)'L', NULL, NULL, 6, 0, K_TICKS_FOREVER);
K_THREAD_DEFINE(wait_high, STACK, waiter_entry, (void *)'H', NULL, NULL, 5, 0, K_TICKS_FOREVER);

void lab_wait_queue(void)
{
	k_thread_start(wait_low);
	k_msleep(20);
	k_thread_start(wait_high);
	k_msleep(20);
	k_sem_give(&lab_sem);
	k_sem_give(&lab_sem);
	k_msleep(20);
	printk("wait_queue: order=%c%c ret=%d,%d\n", wake_order[0], wake_order[1], wake_ret[0], wake_ret[1]);
}

/* Ch7：沒有人 give，等 20 ms 就放棄 */
volatile int timeout_ret;

void lab_wait_timeout(void)
{
	timeout_ret = k_sem_take(&lab_sem, K_MSEC(20));
	printk("wait_timeout: ret=%d\n", timeout_ret);
}

/* Ch7：同一個 10 ms 計時器，分別在 k_sched_lock 和 irq_lock 期間到期 */
volatile uint32_t lock_isr_ran;

void lock_timer_isr(struct k_timer *timer)
{
	lock_isr_ran++;
}
K_TIMER_DEFINE(lock_timer, lock_timer_isr, NULL);

void lab_irq_lock(void)
{
	k_timer_start(&lock_timer, K_MSEC(10), K_NO_WAIT);
	k_sched_lock();
	k_busy_wait(40000);
	uint32_t in_sched_lock = lock_isr_ran;

	k_sched_unlock();

	lock_isr_ran = 0;
	k_timer_start(&lock_timer, K_MSEC(10), K_NO_WAIT);
	unsigned int key = irq_lock();

	k_busy_wait(40000);
	uint32_t in_irq_lock = lock_isr_ran;

	irq_unlock(key);
	k_busy_wait(1000);
	printk("irq_lock: in_sched_lock=%u in_irq_lock=%u after=%u\n", in_sched_lock, in_irq_lock, lock_isr_ran);
}

/* Ch7 第 1 回：巢狀上鎖，看每一層拿到的 key 和 BASEPRI */
void lab_irq_nested(void)
{
	unsigned int outer = irq_lock();
	unsigned int inner = irq_lock();

	irq_unlock(inner);
	uint32_t after_inner = __get_BASEPRI();

	irq_unlock(outer);
	uint32_t after_outer = __get_BASEPRI();

	printk("irq_nested: outer=0x%x inner=0x%x after_inner=0x%x after_outer=0x%x\n",
	       outer, inner, after_inner, after_outer);
}

/* Ch7 第 5 回：故意寫錯的等待。檢查和睡著之間，中斷是開的 */
volatile uint32_t flag_set;
static k_tid_t flag_waiter;

void flag_timer_isr(struct k_timer *timer)
{
	flag_set = 1;
	k_wakeup(flag_waiter);
}
K_TIMER_DEFINE(flag_timer, flag_timer_isr, NULL);

void lab_lost_wakeup(void)
{
	int32_t left = -1;

	flag_waiter = k_current_get();
	k_timer_start(&flag_timer, K_MSEC(10), K_NO_WAIT);
	if (!flag_set) {
		k_busy_wait(20000); /* 把空窗放大到 20 ms，計時器在這裡到期 */
		left = k_msleep(50);
	}
	printk("lost_wakeup: flag=%u left=%d\n", flag_set, left);
}

/* Ch5 第 6 回：兩個同優先級、從不讓出的執行緒 */
volatile uint32_t spin_a_count, spin_b_count;

static void spin_entry(void *counter, void *p2, void *p3)
{
	volatile uint32_t *n = counter;

	for (;;) {
		(*n)++;
	}
}
K_THREAD_DEFINE(spin_a, STACK, spin_entry, (void *)&spin_a_count, NULL, NULL, 7, 0, K_TICKS_FOREVER);
K_THREAD_DEFINE(spin_b, STACK, spin_entry, (void *)&spin_b_count, NULL, NULL, 7, 0, K_TICKS_FOREVER);

void lab_time_slice(void)
{
	k_thread_start(spin_a);
	k_thread_start(spin_b);
	k_msleep(500);
	k_thread_abort(spin_a);
	k_thread_abort(spin_b);
	printk("time_slice: a=%d b=%d\n", spin_a_count > 0, spin_b_count > 0);
}

int main(void)
{
	lab_sched_lock();
	lab_isr_work();
	lab_wait_queue();
	lab_wait_timeout();
	lab_irq_lock();
	lab_irq_nested();
	lab_lost_wakeup();
	lab_time_slice();
	printk("lab done\n");
	return 0;
}
