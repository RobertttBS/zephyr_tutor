/*
 * 教材自製的 SoC PM hook。真實晶片在這裡設定時脈、穩壓器和睡眠模式；
 * 這份只執行 WFI，三個電源狀態在 QEMU 上的行為完全一樣。
 */
#include <zephyr/kernel.h>
#include <zephyr/arch/arch_interface.h>
#include <zephyr/pm/pm.h>
#include <cmsis_core.h>

volatile uint32_t pm_entries;
volatile enum pm_state pm_last_state;

void pm_state_set(enum pm_state state, uint8_t substate_id)
{
	ARG_UNUSED(substate_id);

	unsigned int key = arch_pm_state_set_prepare();

	pm_last_state = state;
	pm_entries++;
	__WFI();

	arch_pm_state_set_finish(key);
}

void pm_state_exit_post_ops(enum pm_state state, uint8_t substate_id)
{
	ARG_UNUSED(state);
	ARG_UNUSED(substate_id);
}
