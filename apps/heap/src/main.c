/* 教材自製範例（Ch9）。現成的 sys_heap sample 看不到碎片、合併、slab 和等待。 */
#include <zephyr/kernel.h>
#include <zephyr/sys/printk.h>
#include <zephyr/sys/sys_heap.h>

#define STACK 768

/* 讓 GDB 停在每一步之後：break lab_step */
__noinline void lab_step(int n)
{
	__asm__ volatile("" : : "r"(n) : "memory");
}

/* 一塊 256 B 的記憶體，交給 sys_heap 管理 */
static char __aligned(8) heap_mem[256];
struct sys_heap lab_sys_heap;
void *volatile pa, *volatile pb, *volatile pc, *volatile pd, *volatile pe;

void lab_fragment(void)
{
	sys_heap_init(&lab_sys_heap, heap_mem, sizeof(heap_mem));
	lab_step(0);

	pa = sys_heap_alloc(&lab_sys_heap, 40);
	lab_step(1);
	pb = sys_heap_alloc(&lab_sys_heap, 40);
	pc = sys_heap_alloc(&lab_sys_heap, 40);
	pd = sys_heap_alloc(&lab_sys_heap, 40);
	lab_step(2);

	sys_heap_free(&lab_sys_heap, pa);
	lab_step(3);
	sys_heap_free(&lab_sys_heap, pc);
	lab_step(4);

	/* 空的總量夠，但沒有一段連續的夠大 */
	pe = sys_heap_alloc(&lab_sys_heap, 60);
	printk("fragment: a=%p b=%p c=%p d=%p alloc60=%p\n", pa, pb, pc, pd, pe);
	lab_step(5);

	sys_heap_free(&lab_sys_heap, pb);
	lab_step(6);
	pe = sys_heap_alloc(&lab_sys_heap, 60);
	printk("merge: alloc60=%p\n", pe);
	lab_step(7);
}

/* 固定大小的區塊池：4 塊，每塊 32 B */
K_MEM_SLAB_DEFINE(lab_slab, 32, 4, 4);
void *volatile blk[5];
volatile int slab_ret;
void *volatile waiter_got;

static void slab_waiter(void *p1, void *p2, void *p3)
{
	void *m;

	k_mem_slab_alloc(&lab_slab, &m, K_FOREVER);
	waiter_got = m;
}
K_THREAD_DEFINE(slab_wait, STACK, slab_waiter, NULL, NULL, NULL, -1, 0, K_TICKS_FOREVER);

void lab_slab_demo(void)
{
	void *m;

	lab_step(10);
	for (int i = 0; i < 4; i++) {
		k_mem_slab_alloc(&lab_slab, &m, K_NO_WAIT);
		blk[i] = m;
		lab_step(11 + i);
	}
	slab_ret = k_mem_slab_alloc(&lab_slab, &m, K_NO_WAIT);
	printk("slab: b0=%p b1=%p b2=%p b3=%p fifth=%d\n", blk[0], blk[1], blk[2], blk[3], slab_ret);

	k_mem_slab_free(&lab_slab, blk[1]);
	lab_step(15);
	k_mem_slab_free(&lab_slab, blk[3]);
	lab_step(16);
	k_mem_slab_alloc(&lab_slab, &m, K_NO_WAIT);
	blk[4] = m;
	printk("slab_reuse: got=%p\n", blk[4]);
	lab_step(17);
	k_mem_slab_alloc(&lab_slab, &m, K_NO_WAIT);

	/* 池空了：waiter 先睡著，main 再還一塊 */
	k_thread_start(slab_wait);
	lab_step(18);
	k_mem_slab_free(&lab_slab, blk[0]);
	lab_step(19);
	printk("slab_wait: freed=%p waiter_got=%p used=%u\n", blk[0], waiter_got,
	       k_mem_slab_num_used_get(&lab_slab));
}

/* 會等待的 heap：兩個執行緒各要 150 B，一次只放得下一個 */
K_HEAP_DEFINE(lab_kheap, 256);
void *volatile held;
void *volatile got_a, *volatile got_b;

static void heap_waiter(void *out, void *p2, void *p3)
{
	*(void *volatile *)out = k_heap_alloc(&lab_kheap, 150, K_FOREVER);
}
K_THREAD_DEFINE(heap_a, STACK, heap_waiter, (void *)&got_a, NULL, NULL, -2, 0, K_TICKS_FOREVER);
K_THREAD_DEFINE(heap_b, STACK, heap_waiter, (void *)&got_b, NULL, NULL, -1, 0, K_TICKS_FOREVER);

void lab_kheap_demo(void)
{
	held = k_heap_alloc(&lab_kheap, 150, K_NO_WAIT);
	void *p = k_heap_alloc(&lab_kheap, 150, K_MSEC(20));

	printk("kheap_timeout: held=%p second=%p\n", held, p);

	k_thread_start(heap_a);
	k_thread_start(heap_b);
	lab_step(20);
	k_heap_free(&lab_kheap, held);
	lab_step(21);
	printk("kheap_wake: a=%p b=%p\n", got_a, got_b);
	k_heap_free(&lab_kheap, got_a);
	lab_step(22);
	printk("kheap_next: b=%p\n", got_b);
}

int main(void)
{
	lab_fragment();
	lab_slab_demo();
	lab_kheap_demo();
	printk("done\n");
	return 0;
}
