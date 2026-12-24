# build: build-user
# qemu: -machine mps2-an385
# B3（hello_world_user）：user thread 的特權狀態，和 k_object_find 實際是哪個函式
tbreak user_function
continue
printf "ch10 b3 user_function: control=0x%x current_is_user_thread=%d\n", $control, _kernel.cpus[0].current == &user_thread
printf "ch10 b3 table entries=%d\n", (int)(sizeof(wordlist) / sizeof(wordlist[0]))
