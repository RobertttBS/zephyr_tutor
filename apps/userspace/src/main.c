/* 教材自製範例（build ID：B14）。user thread 做 5 件事：
 * 讀寫分到的記憶體、用有權限的 semaphore、查詢沒權限的 semaphore、
 * 使用沒權限的 semaphore、寫入核心的變數。後兩件事會讓執行緒被中止。
 */
#include <zephyr/kernel.h>
#include <zephyr/sys/printk.h>
#include <zephyr/app_memory/app_memdomain.h>
#include <zephyr/sys/libc-hooks.h>

#define STACK 1024

/* 分給 user thread 的記憶體 */
K_APPMEM_PARTITION_DEFINE(app_part);
K_APP_BMEM(app_part) volatile uint32_t shared_count;

/* 沒有分給任何人的核心變數 */
volatile uint32_t kernel_secret = 42;

K_SEM_DEFINE(granted_sem, 0, 10);
K_SEM_DEFINE(other_sem, 0, 10);

struct k_mem_domain app_domain;
struct k_thread alice_thread, bob_thread;
K_THREAD_STACK_DEFINE(alice_stack, STACK);
K_THREAD_STACK_DEFINE(bob_stack, STACK);

/* alice：正常使用，最後使用沒有權限的物件 */
static void alice_entry(void *p1, void *p2, void *p3)
{
	shared_count = 1;
	printk("alice: user=%d shared_count=%u\n", k_is_user_context(), shared_count);

	k_sem_give(&granted_sem);
	printk("alice: granted count=%u\n", k_sem_count_get(&granted_sem));

	printk("alice: access_check(other_sem)=%d\n", k_object_access_check(&other_sem));

	k_sem_give(&other_sem);
	printk("alice: still alive\n");
}

/* bob：直接寫核心的變數 */
static void bob_entry(void *p1, void *p2, void *p3)
{
	printk("bob: writing kernel_secret\n");
	kernel_secret = 0;
	printk("bob: still alive\n");
}

/* 預設的處理器會停住整個系統。這裡只回報原因，讓核心中止出錯的執行緒 */
void k_sys_fatal_error_handler(unsigned int reason, const struct arch_esf *esf)
{
	printk("fatal: thread=%s reason=%u\n", k_thread_name_get(k_current_get()), reason);
}

static void run(struct k_thread *t)
{
	k_thread_start(t);
	k_thread_join(t, K_FOREVER);
}

int main(void)
{
	struct k_mem_partition *parts[] = { &app_part, &z_libc_partition };

	k_mem_domain_init(&app_domain, ARRAY_SIZE(parts), parts);

	k_thread_create(&alice_thread, alice_stack, K_THREAD_STACK_SIZEOF(alice_stack),
			alice_entry, NULL, NULL, NULL, -1, K_USER, K_FOREVER);
	k_thread_name_set(&alice_thread, "alice");
	k_mem_domain_add_thread(&app_domain, &alice_thread);
	k_object_access_grant(&granted_sem, &alice_thread);

	k_thread_create(&bob_thread, bob_stack, K_THREAD_STACK_SIZEOF(bob_stack),
			bob_entry, NULL, NULL, NULL, -1, K_USER, K_FOREVER);
	k_thread_name_set(&bob_thread, "bob");
	k_mem_domain_add_thread(&app_domain, &bob_thread);

	run(&alice_thread);
	printk("main: other count=%u\n", k_sem_count_get(&other_sem));
	run(&bob_thread);
	printk("main: kernel_secret=%u\n", kernel_secret);
	return 0;
}
