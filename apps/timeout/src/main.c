/* 教材自製範例（build ID：B12）。用幾個 k_timer 觀察核心的 timeout 串列。 */
#include <zephyr/kernel.h>
#include <zephyr/sys/printk.h>
#include <cmsis_core.h>

/* 第 1 回：睡 1 秒。這段期間計時器中斷進來幾次，用 GDB 數 */
__noinline void lab_idle_second(void)
{
	int64_t before = k_uptime_ticks();

	k_msleep(1000);
	printk("idle_second: slept=%d ticks\n", (int)(k_uptime_ticks() - before));
}

/* 到期紀錄：誰、在開始後第幾個 tick、在哪個例外裡執行 */
volatile char fired_name[8];
volatile int fired_at[8];
volatile uint32_t fired_ipsr[8];
volatile uint32_t fired;
static int64_t start_tick;

static void on_expiry(struct k_timer *timer);

K_TIMER_DEFINE(tm_a, on_expiry, NULL);
K_TIMER_DEFINE(tm_b, on_expiry, NULL);
K_TIMER_DEFINE(tm_c, on_expiry, NULL);

static void on_expiry(struct k_timer *timer)
{
	uint32_t i = fired;

	if (i < ARRAY_SIZE(fired_name) - 1) {
		fired_name[i] = timer == &tm_a ? 'A' : timer == &tm_b ? 'B' : 'C';
		fired_at[i] = (int)(k_uptime_ticks() - start_tick);
		fired_ipsr[i] = __get_IPSR();
		fired = i + 1;
	}
}

/* 先睡一下，讓後面的程式從 tick 邊界剛過的地方開始 */
static void reset_log(void)
{
	k_msleep(10);
	fired = 0;
	start_tick = k_uptime_ticks();
}

/* 第 3 回：每次啟動之後，SysTick 的 LOAD 暫存器被設成多少 cycle */
volatile uint32_t load_after[3];

__noinline void lab_start_three(void)
{
	k_timer_start(&tm_a, K_MSEC(40), K_NO_WAIT);
	load_after[0] = SysTick->LOAD;
	k_timer_start(&tm_b, K_MSEC(20), K_NO_WAIT);
	load_after[1] = SysTick->LOAD;
	k_timer_start(&tm_c, K_MSEC(90), K_NO_WAIT);
	load_after[2] = SysTick->LOAD;
}

/* 第 2–4 回：3 個到期時間不同的 timeout */
__noinline void lab_three(void)
{
	reset_log();
	lab_start_three();
	printk("load: %u,%u,%u ticks\n", (load_after[0] + 60000) / 120000,
	       (load_after[1] + 60000) / 120000, (load_after[2] + 60000) / 120000);
	k_msleep(150);
	printk("three: order=%c%c%c at=%d,%d,%d ipsr=%u\n",
	       fired_name[0], fired_name[1], fired_name[2],
	       fired_at[0], fired_at[1], fired_at[2], fired_ipsr[0]);
}

/* 第 2 回：中途取消排在中間的 A */
__noinline void lab_cancel(void)
{
	reset_log();
	lab_start_three();
	k_timer_stop(&tm_a);
	k_msleep(150);
	printk("cancel: order=%c%c at=%d,%d count=%u\n",
	       fired_name[0], fired_name[1], fired_at[0], fired_at[1], fired);
}

/* 第 5 回：週期計時器，每 30 ms 一次 */
volatile uint32_t period_count;
volatile int period_at[4];

static void on_period(struct k_timer *timer)
{
	if (period_count < ARRAY_SIZE(period_at)) {
		period_at[period_count] = (int)(k_uptime_ticks() - start_tick);
	}
	period_count++;
}
K_TIMER_DEFINE(tm_period, on_period, NULL);

__noinline void lab_periodic(void)
{
	reset_log();
	k_timer_start(&tm_period, K_MSEC(30), K_MSEC(30));
	k_msleep(105);

	uint32_t status = k_timer_status_get(&tm_period);

	k_timer_stop(&tm_period);
	printk("periodic: status=%u at=%d,%d,%d\n",
	       status, period_at[0], period_at[1], period_at[2]);
}

/* 第 5 回：執行緒停下來等計時器到期 */
K_TIMER_DEFINE(tm_sync, NULL, NULL);

__noinline void lab_sync(void)
{
	reset_log();
	k_timer_start(&tm_sync, K_MSEC(20), K_NO_WAIT);

	uint32_t count = k_timer_status_sync(&tm_sync);

	printk("sync: count=%u at=%d\n", count, (int)(k_uptime_ticks() - start_tick));
}

int main(void)
{
	lab_idle_second();
	lab_three();
	lab_cancel();
	lab_periodic();
	lab_sync();
	printk("timeout lab done\n");
	return 0;
}
