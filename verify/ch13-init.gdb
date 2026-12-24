# build: build
# 第 4 回：PRE_KERNEL_1 的執行順序，和 state 在初始化前後的值
break z_cstart
continue
printf "ch13 boot: init_res=%d initialized=%d _char_out is weak=%d\n", __devstate_dts_ord_18.init_res, __devstate_dts_ord_18.initialized, ((unsigned)_char_out & ~1) == (unsigned)arch_printk_char_out
break uart_stellaris.c:uart_stellaris_init
break soc_config.c:uart_stellaris_init
break uart_console_init
continue
printf "ch13 step: driver init %s initialized(uart0)=%d\n", dev->name, __devstate_dts_ord_18.initialized
continue
printf "ch13 step: driver init %s initialized(uart0)=%d\n", dev->name, __devstate_dts_ord_18.initialized
continue
printf "ch13 step: driver init %s initialized(uart0)=%d\n", dev->name, __devstate_dts_ord_18.initialized
continue
printf "ch13 step: soc clock enable RCGC1 before=0x%x\n", *(unsigned int *)0x400FE104
finish
printf "ch13 step: soc clock enable RCGC1 after=0x%x\n", *(unsigned int *)0x400FE104
continue
printf "ch13 step: console init initialized(uart0)=%d initialized(uart2)=%d init_res=%d\n", __devstate_dts_ord_18.initialized, __devstate_dts_ord_22.initialized, __devstate_dts_ord_18.init_res
break main
continue
printf "ch13 main: _char_out is console_out=%d\n", ((unsigned)_char_out & ~1) == (unsigned)console_out
