/* Ch14 的範例：兩個 CPU 上的鎖，以及 CPU1 喚醒 thread 之後 CPU0 的反應。 */
#include <zephyr/kernel.h>
#include <zephyr/sys/printk.h>
#include <zephyr/sys/atomic.h>

#define STACK 2048
#define ROUNDS 100000

/* ---------- 1. 兩個 CPU 同時加同一個變數 ---------- */

enum lock_kind { LOCAL_IRQ, SPINLOCK, GLOBAL_LOCK };

static volatile uint32_t counter;
static atomic_t arrived;
static struct k_spinlock counter_lock;

static void add_worker(void *p1, void *p2, void *p3)
{
	enum lock_kind kind = (enum lock_kind)(uintptr_t)p1;

	/* 兩個 CPU 都到了才開始，確保真的同時在加 */
	atomic_inc(&arrived);
	while (atomic_get(&arrived) < 2) {
	}

	for (int i = 0; i < ROUNDS; i++) {
		if (kind == LOCAL_IRQ) {
			unsigned int key = arch_irq_lock();

			counter++;
			arch_irq_unlock(key);
		} else if (kind == SPINLOCK) {
			k_spinlock_key_t key = k_spin_lock(&counter_lock);

			counter++;
			k_spin_unlock(&counter_lock, key);
		} else {
			unsigned int key = irq_lock();

			counter++;
			irq_unlock(key);
		}
	}
}

K_THREAD_STACK_ARRAY_DEFINE(add_stacks, 2, STACK);
static struct k_thread add_threads[2];

static uint32_t run_counter(enum lock_kind kind)
{
	counter = 0;
	atomic_set(&arrived, 0);
	for (int cpu = 0; cpu < 2; cpu++) {
		k_thread_create(&add_threads[cpu], add_stacks[cpu], STACK,
				add_worker, (void *)(uintptr_t)kind, NULL, NULL,
				5, 0, K_FOREVER);
		k_thread_cpu_pin(&add_threads[cpu], cpu);
	}
	k_thread_start(&add_threads[0]);
	k_thread_start(&add_threads[1]);
	k_thread_join(&add_threads[0], K_FOREVER);
	k_thread_join(&add_threads[1], K_FOREVER);
	return counter;
}

/* ---------- 2. 拿著全域鎖睡覺 ---------- */

static volatile int sleeper_has_lock;
static volatile int other_got_lock;
static volatile int other_got_lock_during_sleep;
static volatile int sleeper_count_after_wake;

static void sleeper_entry(void *p1, void *p2, void *p3)
{
	unsigned int key = irq_lock();

	sleeper_has_lock = 1;
	k_busy_wait(2000);
	k_msleep(50);
	/* 睡醒回來，這裡又拿著全域鎖了 */
	other_got_lock_during_sleep = other_got_lock;
	sleeper_count_after_wake = k_current_get()->base.global_lock_count;
	irq_unlock(key);
}

static void other_entry(void *p1, void *p2, void *p3)
{
	while (!sleeper_has_lock) {
	}

	unsigned int key = irq_lock();

	other_got_lock = 1;
	irq_unlock(key);
}

K_THREAD_STACK_DEFINE(sleeper_stack, STACK);
K_THREAD_STACK_DEFINE(other_stack, STACK);
static struct k_thread sleeper_thread, other_thread;

/* ---------- 3. CPU1 喚醒 high，CPU0 要換人 ---------- */

#define LOW_PRIO 10
#define HIGH_PRIO 5
#define WAKER_PRIO 1

K_SEM_DEFINE(wake_sem, 0, 1);
static volatile int high_done;
static volatile int low_finished;
static volatile int low_finished_first;
static volatile int high_cpu = -1;
static volatile int waker_cpu = -1;
static volatile uint32_t give_cycle;
static volatile uint32_t run_cycle;

static int this_cpu(void)
{
	unsigned int key = arch_irq_lock();
	int id = arch_curr_cpu()->id;

	arch_irq_unlock(key);
	return id;
}

/* 佔住 CPU0 的 thread：一直轉，最多 200 ms */
static void low_entry(void *p1, void *p2, void *p3)
{
	uint32_t start = k_cycle_get_32();

	while (!high_done &&
	       k_cyc_to_ms_floor32(k_cycle_get_32() - start) < 200) {
	}
	low_finished = 1;
}

static void high_entry(void *p1, void *p2, void *p3)
{
	k_sem_take(&wake_sem, K_FOREVER);

	run_cycle = k_cycle_get_32();
	high_cpu = this_cpu();
	low_finished_first = low_finished;
	high_done = 1;
}

static void waker_entry(void *p1, void *p2, void *p3)
{
	k_busy_wait(20000);	/* 等 low 在 CPU0 上跑起來 */
	waker_cpu = this_cpu();
	give_cycle = k_cycle_get_32();
	k_sem_give(&wake_sem);
	while (!high_done) {	/* 不讓出 CPU1 */
	}
}

K_THREAD_STACK_DEFINE(low_stack, STACK);
K_THREAD_STACK_DEFINE(high_stack, STACK);
K_THREAD_STACK_DEFINE(waker_stack, STACK);
static struct k_thread low_thread, high_thread, waker_thread;

void release_demo(void);	/* release.c */

int main(void)
{
	/* 1 */
	uint32_t n = run_counter(LOCAL_IRQ);

	printk("local_irq: lost=%d\n", n < 2 * ROUNDS);
	n = run_counter(SPINLOCK);
	printk("spinlock: count=%u\n", n);
	n = run_counter(GLOBAL_LOCK);
	printk("irq_lock: count=%u\n", n);

	/* 2：兩條都用合作式優先級，不做時間切片（原因見教材 Ch14 第 3 回） */
	k_thread_create(&sleeper_thread, sleeper_stack, STACK, sleeper_entry,
			NULL, NULL, NULL, K_PRIO_COOP(2), 0, K_FOREVER);
	k_thread_create(&other_thread, other_stack, STACK, other_entry,
			NULL, NULL, NULL, K_PRIO_COOP(2), 0, K_FOREVER);
	k_thread_cpu_pin(&sleeper_thread, 0);
	k_thread_cpu_pin(&other_thread, 1);
	k_thread_start(&sleeper_thread);
	k_thread_start(&other_thread);
	k_thread_join(&sleeper_thread, K_FOREVER);
	k_thread_join(&other_thread, K_FOREVER);
	printk("global_sleep: other_got_lock=%d count_after_wake=%d\n",
	       other_got_lock_during_sleep, sleeper_count_after_wake);

	release_demo();

	/* 3 */
	k_thread_create(&high_thread, high_stack, STACK, high_entry,
			NULL, NULL, NULL, HIGH_PRIO, 0, K_FOREVER);
	k_thread_create(&low_thread, low_stack, STACK, low_entry,
			NULL, NULL, NULL, LOW_PRIO, 0, K_FOREVER);
	k_thread_create(&waker_thread, waker_stack, STACK, waker_entry,
			NULL, NULL, NULL, WAKER_PRIO, 0, K_FOREVER);
	k_thread_name_set(&high_thread, "high");
	k_thread_name_set(&low_thread, "low");
	k_thread_name_set(&waker_thread, "waker");
	k_thread_cpu_pin(&low_thread, 0);
	k_thread_cpu_pin(&waker_thread, 1);

	k_thread_start(&high_thread);
	k_thread_start(&low_thread);
	k_thread_start(&waker_thread);
	k_thread_join(&waker_thread, K_FOREVER);
	k_thread_join(&high_thread, K_FOREVER);
	k_thread_join(&low_thread, K_FOREVER);

	printk("wake: waker_cpu=%d high_cpu=%d low_finished_first=%d\n",
	       waker_cpu, high_cpu, low_finished_first);
	printk("wake: latency_under_5ms=%d\n",
	       k_cyc_to_ms_floor32(run_cycle - give_cycle) < 5);
	printk("done\n");
	return 0;
}
