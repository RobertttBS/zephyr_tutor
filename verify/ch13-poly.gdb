# build: build-device-app
# 第 5 回：同一個 uart_poll_out，兩個不同的函式
break main
continue
printf "ch13 poly: con poll_out is stellaris=%d ram poll_out is ram=%d\n", ((unsigned)((struct uart_driver_api *)__device_dts_ord_18.api)->poll_out & ~1) == (unsigned)uart_stellaris_poll_out, ((unsigned)((struct uart_driver_api *)__device_ram_uart.api)->poll_out & ~1) == (unsigned)ram_uart_poll_out
printf "ch13 poly: ram init_res=%d initialized=%d broken init_res=%d initialized=%d\n", __device_ram_uart.state->init_res, __device_ram_uart.state->initialized, __device_broken_uart.state->init_res, __device_broken_uart.state->initialized
printf "ch13 poly: _uart_driver_api list=[0x%x,0x%x) stellaris=0x%x ram=0x%x\n", &_uart_driver_api_list_start, &_uart_driver_api_list_end, &uart_stellaris_driver_api, &ram_uart_api
printf "ch13 poly: devices=%d\n", ((char *)&_device_list_end - (char *)&_device_list_start) / sizeof(struct device)
