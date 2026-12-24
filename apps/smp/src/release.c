/* Ch14 第 3 回：CPU0 還拿著全域鎖時，CPU1 呼叫 k_thread_priority_set，鎖會被清掉。 */
#include <zephyr/kernel.h>
#include <zephyr/sys/printk.h>

#define STACK 2048

static volatile int holder_has_lock;
static volatile int intruder_got_lock;
static volatile int got_lock_inside;

static void holder_entry(void *p1, void *p2, void *p3)
{
	unsigned int key = irq_lock();

	holder_has_lock = 1;
	k_busy_wait(50000);	/* 一直在 CPU0 上執行，沒有睡覺，也沒有換人 */
	got_lock_inside = intruder_got_lock;
	irq_unlock(key);
}

static void changer_entry(void *p1, void *p2, void *p3)
{
	while (!holder_has_lock) {
	}
	/* 把自己降到 intruder 後面，CPU1 立刻換人 */
	k_thread_priority_set(k_current_get(), 7);
}

static void intruder_entry(void *p1, void *p2, void *p3)
{
	unsigned int key = irq_lock();

	intruder_got_lock = 1;
	irq_unlock(key);
}

K_THREAD_STACK_DEFINE(holder_stack, STACK);
K_THREAD_STACK_DEFINE(changer_stack, STACK);
K_THREAD_STACK_DEFINE(intruder_stack, STACK);
static struct k_thread holder_thread, changer_thread, intruder_thread;

void release_demo(void)
{
	k_thread_create(&holder_thread, holder_stack, STACK, holder_entry,
			NULL, NULL, NULL, 5, 0, K_FOREVER);
	k_thread_create(&changer_thread, changer_stack, STACK, changer_entry,
			NULL, NULL, NULL, 5, 0, K_FOREVER);
	k_thread_create(&intruder_thread, intruder_stack, STACK, intruder_entry,
			NULL, NULL, NULL, 6, 0, K_FOREVER);
	k_thread_cpu_pin(&holder_thread, 0);
	k_thread_cpu_pin(&changer_thread, 1);
	k_thread_cpu_pin(&intruder_thread, 1);
	k_thread_start(&changer_thread);
	k_thread_start(&holder_thread);
	k_thread_start(&intruder_thread);
	k_thread_join(&holder_thread, K_FOREVER);
	k_thread_join(&changer_thread, K_FOREVER);
	k_thread_join(&intruder_thread, K_FOREVER);
	printk("global_release: other_got_lock_inside=%d\n", got_lock_inside);
}
