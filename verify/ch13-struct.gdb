# build: build
# 第 1–3 回：struct device 的欄位、大小、各物件的位址
set print address on
break main
continue
printf "ch13 sizeof: device=%d init_entry=%d state=%d config=%d data=%d api=%d\n", sizeof(struct device), sizeof(struct init_entry), sizeof(struct device_state), sizeof(struct uart_stellaris_config), sizeof(struct uart_stellaris_dev_data_t), sizeof(struct uart_driver_api)
printf "ch13 addr: dev0=0x%x dev1=0x%x dev2=0x%x\n", &__device_dts_ord_18, &__device_dts_ord_19, &__device_dts_ord_22
printf "ch13 dev0: name=%s config=0x%x api=0x%x state=0x%x data=0x%x init=0x%x flags=%d\n", __device_dts_ord_18.name, __device_dts_ord_18.config, __device_dts_ord_18.api, __device_dts_ord_18.state, __device_dts_ord_18.data, __device_dts_ord_18.ops.init, __device_dts_ord_18.flags
printf "ch13 dev1: config=0x%x api=0x%x state=0x%x data=0x%x\n", __device_dts_ord_19.config, __device_dts_ord_19.api, __device_dts_ord_19.state, __device_dts_ord_19.data
printf "ch13 cfg0: uart=0x%x sys_clk_freq=%u  data0: baud_rate=%u\n", ((struct uart_stellaris_config *)__device_dts_ord_18.config)->uart, ((struct uart_stellaris_config *)__device_dts_ord_18.config)->sys_clk_freq, ((struct uart_stellaris_dev_data_t *)__device_dts_ord_18.data)->baud_rate
printf "ch13 api: poll_in=0x%x poll_out=0x%x err_check=0x%x configure=0x%x config_get=0x%x\n", ((struct uart_driver_api *)__device_dts_ord_18.api)->poll_in, ((struct uart_driver_api *)__device_dts_ord_18.api)->poll_out, ((struct uart_driver_api *)__device_dts_ord_18.api)->err_check, ((struct uart_driver_api *)__device_dts_ord_18.api)->configure, ((struct uart_driver_api *)__device_dts_ord_18.api)->config_get
printf "ch13 name: dev0=0x%x dev1=0x%x dev2=0x%x len=%d\n", __device_dts_ord_18.name, __device_dts_ord_19.name, __device_dts_ord_22.name, sizeof("uart@4000c000")
printf "ch13 data0: ram=0x%x flash_image=%u\n", __device_dts_ord_18.data, *(unsigned int *)((char *)&__data_region_load_start + ((char *)__device_dts_ord_18.data - (char *)&__data_region_start))
set $i = 0
while $i < 5
  printf "ch13 entry%d: at=0x%x init_fn=0x%x dev=0x%x\n", $i, &__init_PRE_KERNEL_1_start[$i], __init_PRE_KERNEL_1_start[$i].init_fn, __init_PRE_KERNEL_1_start[$i].dev
  set $i = $i + 1
end
printf "ch13 data region: start=0x%x end=0x%x\n", &__data_region_start, &__data_region_end
