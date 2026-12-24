/*
 * Ch15 的範例：追蹤 hook、thread analyzer、stack sentinel、fatal error 和 coredump。
 * 同一份程式用不同的 .conf 建出 3 個版本（見 prj.conf、trace.conf、sentinel.conf）。
 */
#include <zephyr/kernel.h>
#include <zephyr/fatal.h>
#include <zephyr/debug/thread_analyzer.h>

#define ROUNDS 3

K_SEM_DEFINE(dbg_sem, 0, ROUNDS);

#ifdef CONFIG_TRACING
/* 覆寫 tracing_user.c 裡的 __weak 函式。只數 dbg_sem 的次數 */
volatile uint32_t dbg_trace_give;
volatile uint32_t dbg_trace_take;

void sys_trace_k_sem_give_enter_user(struct k_sem *sem)
{
	if (sem == &dbg_sem) {
		dbg_trace_give++;
	}
}

void sys_trace_k_sem_take_enter_user(struct k_sem *sem, k_timeout_t timeout)
{
	if (sem == &dbg_sem) {
		dbg_trace_take++;
	}
}
#endif /* CONFIG_TRACING */

/* worker：每拿到一次 semaphore，就用掉一塊堆疊 */
static void worker_entry(void *a, void *b, void *c)
{
	for (int i = 0; i < ROUNDS; i++) {
		volatile uint8_t scratch[200];

		k_sem_take(&dbg_sem, K_FOREVER);
		for (int j = 0; j < sizeof(scratch); j++) {
			scratch[j] = j;
		}
	}
	k_sleep(K_FOREVER);
}

K_THREAD_DEFINE(worker, 512, worker_entry, NULL, NULL, NULL, 5, 0, 0);

#ifdef CONFIG_STACK_SENTINEL
/* 哨兵版才跑：直接改掉自己堆疊最低的 4 byte，模擬堆疊溢位 */
static void greedy_entry(void *a, void *b, void *c)
{
	uint32_t *low = (uint32_t *)k_current_get()->stack_info.start;

	printk("greedy: sentinel=0x%08x\n", *low);
	*low = 0x12345678;
	printk("greedy: overwritten, now sleeping\n");
	k_msleep(1);
	printk("greedy: never printed\n");
}

K_THREAD_STACK_DEFINE(greedy_stack, 512);
static struct k_thread greedy_data;

/* 覆寫 kernel/fatal.c 的 __weak 版本：堆疊檢查失敗時返回，讓核心只結束那個 thread */
void k_sys_fatal_error_handler(unsigned int reason, const struct arch_esf *esf)
{
	printk("handler: reason=%u thread=%s\n", reason, k_thread_name_get(k_current_get()));
	if (reason != K_ERR_STACK_CHK_FAIL) {
		k_fatal_halt(reason);
	}
}
#endif /* CONFIG_STACK_SENTINEL */

/* 故意除以 0：Cortex-M3 上 Zephyr 開了除以 0 的陷阱，會進 usage fault */
__noinline uint32_t average(uint32_t total, uint32_t count)
{
	return total / count;
}

__noinline void handle_packet(uint32_t length)
{
	volatile uint32_t samples = 0; /* 忘了檢查：沒有任何樣本 */

	printk("avg=%u\n", average(length, samples));
}

static void crasher_entry(void *a, void *b, void *c)
{
	handle_packet(0xCAFE);
}

K_THREAD_STACK_DEFINE(crasher_stack, 768);
static struct k_thread crasher_data;

int main(void)
{
	for (int i = 0; i < ROUNDS; i++) {
		k_sem_give(&dbg_sem);
		k_msleep(1);
	}

#ifdef CONFIG_TRACING
	printk("trace: give=%u take=%u\n", dbg_trace_give, dbg_trace_take);
#endif

	thread_analyzer_print(0);

#ifdef CONFIG_STACK_SENTINEL
	k_thread_create(&greedy_data, greedy_stack, K_THREAD_STACK_SIZEOF(greedy_stack),
			greedy_entry, NULL, NULL, NULL, -1, 0, K_FOREVER);
	k_thread_name_set(&greedy_data, "greedy");
	k_thread_start(&greedy_data);
	printk("main: still alive, greedy state=0x%x\n", greedy_data.base.thread_state);
#endif

	k_thread_create(&crasher_data, crasher_stack, K_THREAD_STACK_SIZEOF(crasher_stack),
			crasher_entry, NULL, NULL, NULL, 3, 0, K_FOREVER);
	k_thread_name_set(&crasher_data, "crasher");
	k_thread_start(&crasher_data);
	k_sleep(K_FOREVER);
	return 0;
}
