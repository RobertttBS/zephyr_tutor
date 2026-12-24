# build: build
# CW：printk 的第一個字元一路走到 UART 的資料暫存器
break main
continue
break console_out
continue
printf "ch13 console_out: c=0x%x\n", $r0
break *uart_stellaris_poll_out
continue
printf "ch13 poll_out: r0=0x%x r1=0x%x lr is console_out=%d\n", $r0, $r1, $lr > (unsigned)console_out && $lr < (unsigned)console_out + 40
printf "ch13 config: r0->config=0x%x uart=0x%x FR=0x%x\n", ((struct device *)$r0)->config, ((struct uart_stellaris_config *)((struct device *)$r0)->config)->uart, *(unsigned int *)0x4000c018
stepi
printf "ch13 ldr1: r3=0x%x\n", $r3
stepi
printf "ch13 ldr2: r3=0x%x\n", $r3
stepi
printf "ch13 ldr3: r2=0x%x bit7=%d\n", $r2, ($r2 >> 7) & 1
