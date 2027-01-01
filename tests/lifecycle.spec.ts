import { expect, test, type Page } from "@playwright/test";

type Stats = { draws: number; lost: number; textures: number; framebuffers: number };

async function initialize(page: Page) {
  await page.addInitScript(() => {
    type Counts = { draws: number; lost: number; textures: number; framebuffers: number };
    const counts = new WeakMap<HTMLCanvasElement, Counts>();
    const stats = (canvas: HTMLCanvasElement) => {
      let found = counts.get(canvas);
      if (!found) {
        found = { draws: 0, lost: 0, textures: 0, framebuffers: 0 };
        counts.set(canvas, found);
        canvas.addEventListener("webglcontextlost", () => found!.lost++);
      }
      return found;
    };
    const installed = new WeakSet<WebGLRenderingContext | WebGL2RenderingContext>();
    const getContext = HTMLCanvasElement.prototype.getContext;
    // Preserve the real browser implementation and only count GL operations.
    HTMLCanvasElement.prototype.getContext = function (...args: Parameters<typeof getContext>) {
      const context = Reflect.apply(getContext, this, args);
      if (context instanceof WebGLRenderingContext || context instanceof WebGL2RenderingContext) {
        if (!installed.has(context)) {
          installed.add(context);
          const counter = stats(this);
          for (const key of ["drawArrays", "drawElements"] as const) {
            const original = context[key];
            context[key] = function (...values: unknown[]) {
              counter.draws++;
              return Reflect.apply(original, this, values);
            } as typeof original;
          }
          const methods = [
            ["createTexture", "deleteTexture", "textures"],
            ["createFramebuffer", "deleteFramebuffer", "framebuffers"],
          ] as const;
          for (const [create, remove, field] of methods) {
            const allocate = context[create];
            const free = context[remove];
            const resources = new Set<unknown>();
            Object.assign(context, {
              [create](...values: unknown[]) {
                const result = Reflect.apply(allocate, this, values);
                if (result && !resources.has(result)) {
                  resources.add(result);
                  counter[field]++;
                }
                return result;
              },
              [remove](resource: unknown) {
                if (resources.delete(resource)) counter[field]--;
                return Reflect.apply(free, this, [resource]);
              },
            });
          }
        }
      }
      return context;
    } as typeof getContext;
    Object.assign(window, { motionStats: stats });
  });
}

const counts = (page: Page, selector: string): Promise<Stats> =>
  page.locator(selector).evaluate((canvas) => {
    const target = window as unknown as { motionStats: (canvas: HTMLCanvasElement) => Stats };
    return { ...target.motionStats(canvas as HTMLCanvasElement) };
  });

test("StrictMode preserves real WebGL rendering and prop-driven rebuilds", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await initialize(page);
  await page.goto("/tests/fixture.html");
  await expect.poll(async () => (await counts(page, "#effect canvas")).draws).toBeGreaterThan(0);
  await expect.poll(async () => (await counts(page, "#fluid canvas")).draws).toBeGreaterThan(0);
  expect((await counts(page, "#effect canvas")).lost).toBe(0);
  expect((await counts(page, "#fluid canvas")).textures).toBe(8);
  const previousDraws = (await counts(page, "#fluid canvas")).draws;
  await page.getByRole("button", { name: "Change fluid preset" }).click();
  await expect.poll(async () => (await counts(page, "#fluid canvas")).draws).toBeGreaterThan(previousDraws);
  expect((await counts(page, "#fluid canvas")).lost).toBe(0);
  expect((await counts(page, "#fluid canvas")).textures).toBe(8);
  expect((await counts(page, "#fluid canvas")).framebuffers).toBe(8);
  await page.getByRole("button", { name: "Change opacity" }).click();
  await expect(page.locator("#fluid canvas")).toHaveCSS("opacity", /^(0\.4|0\.26)$/);
  await page.locator("#underneath").click();
  await expect(page.locator("#underneath")).toHaveText("Taps: 1");
  await page.getByRole("button", { name: "Toggle quality" }).click();
  await expect.poll(async () => (await counts(page, "#effect canvas")).draws).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Switch effect" }).click();
  await expect.poll(async () => (await counts(page, "#effect canvas")).draws).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Restart effect" }).click();
  await expect.poll(async () => (await counts(page, "#effect canvas")).draws).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("live reduced-motion changes stop animation, and resuming restarts it", async ({ page }) => {
  await initialize(page);
  await page.goto("/tests/fixture.html");
  await expect.poll(async () => (await counts(page, "#effect canvas")).draws).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Let preference-change events settle before sampling the still frame.
  await page.waitForTimeout(600);
  const effect = (await counts(page, "#effect canvas")).draws;
  const fluid = (await counts(page, "#fluid canvas")).draws;
  await page.waitForTimeout(300);
  expect((await counts(page, "#effect canvas")).draws).toBe(effect);
  expect((await counts(page, "#fluid canvas")).draws).toBe(fluid);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(async () => (await counts(page, "#effect canvas")).draws).toBeGreaterThan(effect);
  await expect.poll(async () => (await counts(page, "#fluid canvas")).draws).toBeGreaterThan(fluid);
  await page.getByRole("button", { name: "Pause/resume" }).click();
  const paused = (await counts(page, "#effect canvas")).draws;
  await page.waitForTimeout(300);
  expect((await counts(page, "#effect canvas")).draws).toBe(paused);
});

test("fluid resizing reuses GPU resources safely, including collapsed layouts", async ({ page }) => {
  await page.goto("/tests/fixture.html");
  const result = await page.evaluate(() => (window as unknown as {
    checkFluidResize: () => { initial: number; after: number; lost: boolean };
  }).checkFluidResize());
  expect(result).toEqual({ initial: 0, after: 0, lost: false });
});

test("demo loads the selected effect, supports changing effect and pause/restart", async ({ page }) => {
  await initialize(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#aurora");
  await expect(page.locator("h1")).toContainText("Motion Lab");
  await expect.poll(async () => (await counts(page, "#lab-stage canvas").then(x => x.draws))).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search effects" }).fill("rainbow fluid");
  await page.getByRole("button", { name: "Rainbow fluid", exact: true }).click();
  await expect(page).toHaveURL(/#fluid$/);
  await expect.poll(async () => (await counts(page, "#lab-stage canvas")).draws).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Restart", exact: true }).click();
  await expect.poll(async () => (await counts(page, "#lab-stage canvas")).draws).toBeGreaterThan(0);
  expect((await counts(page, "#lab-stage canvas")).lost).toBe(0);
});
