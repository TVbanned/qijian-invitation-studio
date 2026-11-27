import { chromium } from "playwright-core";
import ExcelJS from "exceljs";
import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const qaDir = path.join(root, ".qa");
const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const appUrl = process.env.APP_URL || "http://127.0.0.1:4173/";

const checks = [];
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
  checks.push(message);
};

async function pngSize(filePath) {
  const buffer = await fs.readFile(filePath);
  assert(buffer.subarray(1, 4).toString() === "PNG", "导出文件为 PNG 格式");
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bytes: buffer.length,
  };
}

async function readActiveProjectUpdatedAt(page) {
  return page.evaluate(async () => {
    const projectId = window.localStorage.getItem(
      "invitation-studio:last-project:v1",
    );
    if (!projectId) return null;
    return new Promise((resolve, reject) => {
      const openRequest = window.indexedDB.open(
        "invitation-studio-projects",
      );
      openRequest.onerror = () => reject(openRequest.error);
      openRequest.onsuccess = () => {
        const database = openRequest.result;
        const transaction = database.transaction("projects", "readonly");
        const request = transaction.objectStore("projects").get(projectId);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          database.close();
          resolve(request.result?.updatedAt ?? null);
        };
      };
    });
  });
}

await fs.mkdir(qaDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ["--no-sandbox"],
});

const context = await browser.newContext({
  acceptDownloads: true,
  viewport: { width: 1440, height: 1100 },
  permissions: ["clipboard-read", "clipboard-write"],
});
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") pageErrors.push(message.text());
});

await page.setViewportSize({ width: 900, height: 1200 });
await page.setContent(`
  <!doctype html>
  <html>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0; width: 900px; height: 1200px; overflow: hidden;
        display: grid; place-items: center;
        background:
          radial-gradient(circle at 75% 20%, rgba(205,180,120,.22), transparent 25%),
          linear-gradient(145deg, #f9f7f0, #ece7db);
        color: #29372f; font-family: "Songti SC", serif;
      }
      .card {
        width: 720px; height: 1020px; position: relative;
        border: 1px solid #bca675; display: flex; align-items: center;
        flex-direction: column; justify-content: center;
        background: rgba(255,253,247,.72);
      }
      .corner {
        position: absolute; width: 60px; height: 60px;
        border-color: #af9361; border-style: solid;
      }
      .tl { top: 28px; left: 28px; border-width: 2px 0 0 2px; }
      .tr { top: 28px; right: 28px; border-width: 2px 2px 0 0; }
      .bl { bottom: 28px; left: 28px; border-width: 0 0 2px 2px; }
      .br { right: 28px; bottom: 28px; border-width: 0 2px 2px 0; }
      .kicker { font: 16px Georgia, serif; letter-spacing: .32em; color: #7f897f; }
      .seal { margin: 68px 0 38px; color: #ad8d55; font-size: 48px; }
      h1 { margin: 0; font-size: 100px; font-weight: 600; letter-spacing: .28em; text-indent: .28em; }
      .rule { width: 240px; height: 1px; margin: 56px 0; background: linear-gradient(90deg, transparent, #b99b66, transparent); }
      .copy { color: #7b725f; font-size: 22px; letter-spacing: .24em; }
      .date { position: absolute; bottom: 58px; color: #858b82; font: 16px Georgia, serif; letter-spacing: .2em; }
    </style>
    <body>
      <main class="card">
        <i class="corner tl"></i><i class="corner tr"></i>
        <i class="corner bl"></i><i class="corner br"></i>
        <div class="kicker">TOGETHER WITH JOY</div>
        <div class="seal">✦</div>
        <h1>诚 邀</h1>
        <div class="rule"></div>
        <div class="copy">敬 请 莅 临</div>
        <div class="date">NOVEMBER · 2026</div>
      </main>
    </body>
  </html>
`);
const sampleImage = path.join(qaDir, "sample-invitation.png");
await page.screenshot({ path: sampleImage });

await page.setViewportSize({ width: 1440, height: 1100 });
await page.goto(appUrl, { waitUntil: "networkidle" });
await page.screenshot({ path: path.join(qaDir, "desktop-empty.png"), fullPage: true });
assert(
  (await page.locator("h1").first().textContent())?.includes(
    "邀请函丝滑生成器",
  ),
  "首屏加载并显示邀请函丝滑生成器",
);
assert(
  (await page.locator(".privacy-note").textContent())?.trim() ===
    "by 琛琪 Chenqi with DS",
  "页头显示作者署名",
);
assert(
  (await page.locator(".page-credit-footer").textContent())?.trim() ===
    "by 琛琪 Chenqi with DS",
  "页面底部显示作者署名",
);
const emptyStageBox = await page.locator(".stage-card").boundingBox();
const controlPanelBox = await page.locator(".control-panel").boundingBox();
assert(
  Boolean(emptyStageBox) &&
    Boolean(controlPanelBox) &&
    Math.abs(emptyStageBox.y - controlPanelBox.y) <= 1 &&
    Math.abs(emptyStageBox.height - controlPanelBox.height) <= 1,
  "桌面端控制面板与海报主模块上下对齐",
);

await page.locator('input[type="file"]').nth(0).setInputFiles(sampleImage);
await page.getByLabel("项目名称").waitFor();
assert(true, "载入邀请函底图后要求输入项目名称");
await page.getByLabel("项目名称").fill("Tracy 发布会");
await page.getByRole("button", { name: "创建项目", exact: true }).click();
await page.locator(".invitation-stage img").waitFor();
assert(await page.locator(".name-overlay").isVisible(), "上传底图后显示姓名定位层");
assert(
  (await page.locator(".project-current strong").textContent()) ===
    "Tracy 发布会",
  "项目创建后显示当前项目名称",
);
await page.locator(".project-library-button").click();
assert(
  (await page.locator(".project-list-item").count()) === 1,
  "新建项目立即进入本地项目库",
);
await page.getByRole("button", { name: "关闭项目库" }).click();
const titleBox = await page.locator(".section-title").boundingBox();
const projectBarBox = await page.locator(".project-bar").boundingBox();
const projectStatusBox = await page.locator(".project-save-status").boundingBox();
assert(
  Boolean(titleBox) &&
    Boolean(projectBarBox) &&
    projectBarBox.x > titleBox.x + titleBox.width &&
    Math.abs(
      projectStatusBox.x +
        projectStatusBox.width / 2 -
        (projectBarBox.x + projectBarBox.width / 2),
    ) <= 1,
  "项目条位于标题右侧且保存状态居中",
);
const canvasToolbarBox = await page.locator(".canvas-toolbar").boundingBox();
const canvasFileMetaBox = await page
  .locator(".canvas-toolbar .file-meta")
  .boundingBox();
assert(
  Boolean(canvasToolbarBox) &&
    Boolean(canvasFileMetaBox) &&
    Math.abs(
      canvasFileMetaBox.x +
        canvasFileMetaBox.width / 2 -
        (canvasToolbarBox.x + canvasToolbarBox.width / 2),
    ) <= 1,
  "图片名称与尺寸在编辑预览栏居中",
);

await page.getByRole("tab", { name: /邀请名单/ }).click();
await page.locator(".names-entry textarea").fill("张三\n李四\n欧阳娜娜");
assert(
  (await page.locator(".recipient-chip").count()) === 3,
  "直接输入姓名并生成三条预览记录",
);
const longTestName =
  "这是一个用于测试自动适配字数功能所以特别特别长的邀请函嘉宾姓名";
await page
  .locator(".names-entry textarea")
  .fill(`张三\n李四\n欧阳娜娜\n${longTestName}`);
await page.locator(".recipient-chip").last().click();
await page.getByRole("tab", { name: "姓名样式" }).click();
const autoFitCheckbox = page.getByRole("checkbox", {
  name: /自动适配字数/,
});
assert(await autoFitCheckbox.isChecked(), "自动适配字数默认开启");
const fittedFontSize = await page
  .locator(".name-overlay")
  .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
await autoFitCheckbox.uncheck();
const fixedFontSize = await page
  .locator(".name-overlay")
  .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
assert(
  fixedFontSize > fittedFontSize * 1.2,
  "姓名过长时自动缩小，关闭后恢复设定字号",
);
await autoFitCheckbox.check();
await page.getByRole("tab", { name: /邀请名单/ }).click();
await page.locator(".names-entry textarea").fill("李四\n雪鸢yukitobi");
await page.locator(".recipient-chip").first().click();
await page.getByRole("tab", { name: "姓名样式" }).click();
const shortNameFontSize = await page
  .locator(".name-overlay")
  .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
await page.getByRole("tab", { name: /邀请名单/ }).click();
await page.locator(".recipient-chip").last().click();
await page.getByRole("tab", { name: "姓名样式" }).click();
const mixedLongNameFontSize = await page
  .locator(".name-overlay")
  .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
assert(
  mixedLongNameFontSize < shortNameFontSize * 0.92,
  "中英混合长姓名会自动调低整体字号",
);
await page.getByRole("tab", { name: /邀请名单/ }).click();
await page.locator(".names-entry textarea").fill("张三\n李四\n欧阳娜娜");

await page.locator(".recipient-chip").nth(1).click();
await page
  .getByLabel("邀约文案模板")
  .fill("【人名】   您好，欢迎参加本次活动。");
const copyEditorSize = await page
  .getByLabel("邀约文案模板")
  .evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      height: element.getBoundingClientRect().height,
      lineHeight: Number.parseFloat(style.lineHeight),
    };
  });
assert(
  copyEditorSize.height >= copyEditorSize.lineHeight * 10,
  "邀约文案编辑框至少可同时查看 10 行",
);
assert(
  (await page.locator(".copy-preview-text").textContent()) ===
    "李四您好，欢迎参加本次活动。",
  "文案按画布当前姓名替换且人名前后不添加空格",
);
await page.getByRole("button", { name: "一键复制" }).click();
assert(
  (await page.evaluate(() => navigator.clipboard.readText())) ===
    "李四您好，欢迎参加本次活动。",
  "一键复制输出与页面姓名同步的文案",
);

const nameBox = await page.locator(".name-overlay").boundingBox();
assert(Boolean(nameBox), "姓名定位层可测量");
await page.mouse.move(nameBox.x + nameBox.width / 2, nameBox.y + nameBox.height / 2);
await page.mouse.down();
await page.mouse.move(nameBox.x + nameBox.width / 2 + 45, nameBox.y + nameBox.height / 2 - 24);
await page.mouse.up();
await page.getByRole("tab", { name: "姓名样式" }).click();
const movedX = await page.locator(".position-grid input").first().inputValue();
const movedY = await page.locator(".position-grid input").nth(1).inputValue();
assert(Number(movedX) > 50, "拖动姓名后水平坐标发生变化");

const lockedStartBox = await page.locator(".name-overlay").boundingBox();
await page.mouse.move(
  lockedStartBox.x + lockedStartBox.width / 2,
  lockedStartBox.y + lockedStartBox.height / 2,
);
await page.mouse.down();
await page.keyboard.down("Shift");
await page.mouse.move(
  lockedStartBox.x + lockedStartBox.width / 2 + 42,
  lockedStartBox.y + lockedStartBox.height / 2 + 22,
);
await page.keyboard.up("Shift");
await page.mouse.up();
const lockedX = await page.locator(".position-grid input").first().inputValue();
const lockedY = await page.locator(".position-grid input").nth(1).inputValue();
assert(
  Number(lockedX) > Number(movedX) && lockedY === movedY,
  "按住 Shift 拖动时保持纵向位置不变",
);

await page.getByRole("button", { name: "水平居中" }).click();
const horizontalCenterX = await page.locator(".position-grid input").first().inputValue();
const horizontalCenterY = await page.locator(".position-grid input").nth(1).inputValue();
assert(
  horizontalCenterX === "50" && horizontalCenterY === lockedY,
  "水平居中只修改 X 坐标",
);
await page.getByRole("button", { name: "垂直居中" }).click();
const verticalCenterX = await page.locator(".position-grid input").first().inputValue();
const verticalCenterY = await page.locator(".position-grid input").nth(1).inputValue();
assert(
  verticalCenterX === "50" && verticalCenterY === "50",
  "垂直居中只修改 Y 坐标",
);
const positionLock = page.locator(".position-lock-button");
await positionLock.click();
assert(
  (await positionLock.getAttribute("aria-checked")) === "true" &&
    (await page.locator(".position-grid input").first().isDisabled()) &&
    (await page.locator(".position-grid input").nth(1).isDisabled()),
  "锁定后禁用姓名位置参数调整",
);
const lockedNameBox = await page.locator(".name-overlay").boundingBox();
await page.mouse.move(
  lockedNameBox.x + lockedNameBox.width / 2,
  lockedNameBox.y + lockedNameBox.height / 2,
);
await page.mouse.down();
await page.mouse.move(
  lockedNameBox.x + lockedNameBox.width / 2 + 55,
  lockedNameBox.y + lockedNameBox.height / 2 + 30,
);
await page.mouse.up();
assert(
  (await page.locator(".position-grid input").first().inputValue()) === "50" &&
    (await page.locator(".position-grid input").nth(1).inputValue()) === "50",
  "锁定后拖动鼠标不会移动姓名",
);
await page.getByRole("switch", { name: "解锁姓名位置" }).click();

const glowToggle = page.getByRole("switch", { name: "姓名发光" });
assert(
  (await glowToggle.getAttribute("aria-checked")) === "true",
  "姓名发光默认开启",
);
const glowShadow = await page
  .locator(".name-overlay")
  .evaluate((element) => getComputedStyle(element).textShadow);
assert(glowShadow !== "none", "姓名发光已应用到画布");

const fixedToggle = page.getByRole("switch", { name: "固定当前样式" });
await fixedToggle.click();
assert(
  (await fixedToggle.getAttribute("aria-checked")) === "true",
  "当前模式可以保存并固定",
);
const fixedConfig = await page.evaluate(() => {
  const value = window.localStorage.getItem(
    "invitation-studio:fixed-config:v1",
  );
  return value ? JSON.parse(value) : null;
});
assert(
  fixedConfig?.style?.x === 50 &&
    fixedConfig?.style?.y === 50 &&
    typeof fixedConfig?.style?.glowStrength === "number",
  "固定模式已写入完整姓名样式配置",
);

await page.getByLabel("模式名称").fill("活动模式");
await page.getByRole("button", { name: "保存当前" }).click();
const savedModes = await page.evaluate(() => {
  const value = window.localStorage.getItem(
    "invitation-studio:mode-archive:v1",
  );
  return value ? JSON.parse(value) : [];
});
assert(
  savedModes.length === 1 &&
    savedModes[0].name === "活动模式" &&
    savedModes[0].style.x === 50 &&
    savedModes[0].copyTemplate === "【人名】   您好，欢迎参加本次活动。",
  "当前模式可连同邀约文案一起保存到存档",
);
await page.locator(".position-grid input").first().fill("44");
await page.getByLabel("邀约文案模板").fill("临时替换文案");
await page.getByRole("button", { name: "读取模式 活动模式" }).click();
assert(
  (await page.locator(".position-grid input").first().inputValue()) === "50" &&
    (await page.getByLabel("邀约文案模板").inputValue()) ===
      "【人名】   您好，欢迎参加本次活动。",
  "读取模式会恢复已保存样式和邀约文案",
);
const [projectConfigDownload] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: "保存项目到本地" }).click(),
]);
const projectConfigPath = path.join(qaDir, "project-config.json");
await projectConfigDownload.saveAs(projectConfigPath);
const projectConfig = JSON.parse(
  await fs.readFile(projectConfigPath, "utf8"),
);
assert(
  projectConfig.app === "qijian-invitation-studio" &&
    projectConfig.kind === "project-config" &&
    projectConfig.version === 2 &&
    projectConfig.currentTextStyle?.x === 50 &&
    projectConfig.copyTemplate === "【人名】   您好，欢迎参加本次活动。" &&
    projectConfig.modeArchive.length === 1 &&
    projectConfig.modeArchive[0].name === "活动模式" &&
    projectConfig.modeArchive[0].copyTemplate ===
      "【人名】   您好，欢迎参加本次活动。",
  "项目配置文件包含当前文字样式、文案和模式存档",
);

await page
  .locator('input[type="file"]')
  .nth(2)
  .setInputFiles("C:\\Windows\\Fonts\\simhei.ttf");
await page.waitForFunction(() =>
  document.querySelector(".font-details strong")?.textContent?.includes(
    "已载入字体文件",
  ),
);
assert(true, "自定义字体已载入并写入本地字体存储");

const stageBeforeZoom = await page.locator(".invitation-stage").boundingBox();
await page.getByRole("button", { name: "放大画布" }).click();
await page.getByRole("button", { name: "放大画布" }).click();
const stageAfterZoom = await page.locator(".invitation-stage").boundingBox();
assert(
  (await page.locator(".zoom-value").textContent()) === "120%" &&
    stageAfterZoom.width > stageBeforeZoom.width * 1.15,
  `画布可放大到 120% 并保持内容比例 (${stageBeforeZoom.width} → ${stageAfterZoom.width})`,
);
const zoomScroll = await page.locator(".invitation-viewport").evaluate((element) => ({
  clientWidth: element.clientWidth,
  scrollWidth: element.scrollWidth,
  clientHeight: element.clientHeight,
  scrollHeight: element.scrollHeight,
}));
assert(
  zoomScroll.scrollWidth > zoomScroll.clientWidth ||
    zoomScroll.scrollHeight > zoomScroll.clientHeight,
  "放大后的画布区域可滚动查看细节",
);
await page.screenshot({ path: path.join(qaDir, "desktop-features.png"), fullPage: true });
await page.getByTitle("恢复 100%").click();
assert(
  (await page.locator(".zoom-value").textContent()) === "100%",
  "缩放比例可一键恢复 100%",
);
await page.locator(".stage-card").dispatchEvent("wheel", {
  deltaY: -100,
  ctrlKey: true,
  cancelable: true,
});
assert(
  (await page.locator(".zoom-value").textContent()) === "110%",
  "Ctrl + 滚轮可以缩放画布",
);
await page.getByTitle("恢复 100%").click();

await page.waitForTimeout(300);
const projectUpdatedAtBeforeExport =
  await readActiveProjectUpdatedAt(page);
const [pngDownload] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: "导出当前邀请函" }).click(),
]);
const pngPath = path.join(qaDir, "export-current.png");
await pngDownload.saveAs(pngPath);
const exportedPng = await pngSize(pngPath);
assert(
  exportedPng.width === 900 && exportedPng.height === 1200,
  "单张导出保持邀请函原始分辨率",
);
await page.waitForFunction(
  async (previousUpdatedAt) => {
    const projectId = window.localStorage.getItem(
      "invitation-studio:last-project:v1",
    );
    if (!projectId) return false;
    return new Promise((resolve) => {
      const openRequest = window.indexedDB.open(
        "invitation-studio-projects",
      );
      openRequest.onsuccess = () => {
        const database = openRequest.result;
        const transaction = database.transaction("projects", "readonly");
        const request = transaction.objectStore("projects").get(projectId);
        request.onsuccess = () => {
          database.close();
          resolve(
            Boolean(request.result?.updatedAt) &&
              request.result.updatedAt !== previousUpdatedAt,
          );
        };
      };
      openRequest.onerror = () => resolve(false);
    });
  },
  projectUpdatedAtBeforeExport,
);
assert(true, "每次导出邀请函都会立即保存一次项目");

await page.getByRole("tab", { name: /导出记录/ }).click();
assert(
  (await page.locator(".record-row").count()) === 1 &&
    (await page.locator(".record-id").textContent()) === "#001" &&
    (await page.locator(".record-row strong").textContent()) === "李四",
  "导出当前邀请函后自动登记姓名与唯一 ID",
);
await page.getByRole("tab", { name: /邀请名单/ }).click();
await page.locator(".recipient-chip").first().click();
await page.getByRole("tab", { name: /导出记录/ }).click();
await page.locator(".record-row").click();
assert(
  (await page.locator(".name-overlay span").textContent()) === "李四" &&
    (await page.locator(".record-row").getAttribute("class"))?.includes(
      "is-active",
    ),
  "点击导出记录可将画布恢复为对应姓名",
);
assert(
  await page.isVisible('button:has-text("复制图片")'),
  "画布工具栏提供明确的复制图片入口",
);
await page.locator(".invitation-stage").click({ button: "right" });
await page.getByText(/邀请函图片已复制，并登记 #002 李四/).waitFor();
await page.waitForFunction(
  () => document.querySelectorAll(".record-row").length === 2,
);
const clipboardTypes = await page.evaluate(async () => {
  const items = await navigator.clipboard.read();
  return items.flatMap((item) => item.types);
});
assert(
  clipboardTypes.includes("image/png"),
  "右键预览可复制图片并将姓名登记到导出记录",
);
const storedExportRecords = await page.evaluate(() => {
  const value = window.localStorage.getItem(
    "invitation-studio:export-records:v1",
  );
  return value ? JSON.parse(value) : [];
});
assert(
  storedExportRecords.length === 2 &&
    storedExportRecords[0].id === "002" &&
    storedExportRecords[0].name === "李四" &&
    storedExportRecords[1].id === "001",
  "复制与导出产生的记录均已持久保存到本机",
);
const [recordsDownload] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: "下载表格" }).click(),
]);
const recordsPath = path.join(qaDir, "export-records.xlsx");
await recordsDownload.saveAs(recordsPath);
const recordsWorkbook = new ExcelJS.Workbook();
await recordsWorkbook.xlsx.readFile(recordsPath);
const recordRows = recordsWorkbook.worksheets[0].getSheetValues();
assert(
  recordRows[1].slice(1).join(",") === "ID,姓名,导出时间,文件名" &&
    recordRows[2][1] === "002" &&
    recordRows[2][2] === "李四" &&
    recordRows[3][1] === "001",
  "复制与导出记录可下载为完整 Excel 表格",
);
await page.getByRole("tab", { name: "姓名样式" }).click();
const [completeProjectDownload] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: "保存项目到本地" }).click(),
]);
const completeProjectPath = path.join(
  qaDir,
  "project-config-with-records.json",
);
await completeProjectDownload.saveAs(completeProjectPath);
const completeProject = JSON.parse(
  await fs.readFile(completeProjectPath, "utf8"),
);
assert(
  completeProject.exportRecords.length === 2 &&
    completeProject.exportRecords[0].name === "李四" &&
    completeProject.modeArchive.length === 1,
  "完整项目配置包含历史导出记录列表",
);

const workbook = new ExcelJS.Workbook();
const worksheet = workbook.addWorksheet("邀请名单");
worksheet.addRows([["姓名"], ["陈一"], ["赵二"]]);
const excelPath = path.join(qaDir, "names.xlsx");
await workbook.xlsx.writeFile(excelPath);
await page.locator('input[type="file"]').nth(1).setInputFiles(excelPath);
await page.waitForFunction(() =>
  document.querySelector(".names-entry textarea")?.value.includes("陈一"),
);
assert(
  (await page.locator(".recipient-chip").count()) === 5,
  "Excel 姓名成功导入并与现有名单合并",
);

const [templateDownload] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: /下载名单模板/ }).click(),
]);
const templatePath = path.join(qaDir, "template.xlsx");
await templateDownload.saveAs(templatePath);
const templateWorkbook = new ExcelJS.Workbook();
await templateWorkbook.xlsx.readFile(templatePath);
const templateNames = templateWorkbook.worksheets[0]
  .getColumn(1)
  .values.filter(Boolean);
assert(
  templateNames.join(",") === "姓名,张三,李四,王五",
  "Excel 名单模板可正常下载并读取",
);

const [zipDownload] = await Promise.all([
  page.waitForEvent("download", { timeout: 20000 }),
  page.getByRole("button", { name: /批量导出 5 份/ }).click(),
]);
const zipPath = path.join(qaDir, "export-all.zip");
await zipDownload.saveAs(zipPath);
const zipStat = await fs.stat(zipPath);
assert(zipStat.size > exportedPng.bytes, "批量导出生成包含多张邀请函的 ZIP");

await page.getByRole("tab", { name: "姓名样式" }).click();
await page.getByRole("switch", { name: "锁定姓名位置" }).click();
await page.waitForTimeout(250);
const persistedPage = await context.newPage();
await persistedPage.goto(appUrl, { waitUntil: "networkidle" });
await persistedPage.waitForFunction(
  () =>
    document.querySelector(".project-current strong")?.textContent ===
    "Tracy 发布会",
);
await persistedPage.locator(".invitation-stage img").waitFor();
assert(true, "重新打开页面后自动恢复最近项目与底图");
await persistedPage.getByRole("tab", { name: /邀请名单/ }).click();
assert(
  (await persistedPage.locator(".recipient-chip").count()) === 5,
  "重新打开项目后自动恢复完整人名名单",
);
await persistedPage.getByRole("tab", { name: "姓名样式" }).click();
assert(
  (await persistedPage
    .getByRole("switch", { name: "解锁姓名位置" })
    .getAttribute("aria-checked")) === "true",
  "重新打开项目后恢复姓名位置锁定状态",
);
const persistedToggle = persistedPage.getByRole("switch", {
  name: "固定当前样式",
});
assert(
  (await persistedToggle.getAttribute("aria-checked")) === "true" &&
    (await persistedPage.locator(".position-grid input").first().inputValue()) ===
      "50" &&
    (await persistedPage.locator(".position-grid input").nth(1).inputValue()) ===
      "50",
  "刷新页面后自动恢复已固定的姓名样式",
);
const persistedExportRecords = await persistedPage.evaluate(() => {
  const value = window.localStorage.getItem(
    "invitation-studio:export-records:v1",
  );
  return value ? JSON.parse(value) : [];
});
assert(
  persistedExportRecords.length === 2 &&
    persistedExportRecords[0].id === "002" &&
    persistedExportRecords[0].name === "李四",
  "刷新页面后导出记录仍然保留",
);
assert(
  (await persistedPage.getByLabel("邀约文案模板").inputValue()) ===
    "【人名】   您好，欢迎参加本次活动。",
  "刷新页面后邀约文案仍然保留",
);
await persistedPage.waitForFunction(() =>
  document.querySelector(".font-details strong")?.textContent?.includes(
    "已载入字体文件",
  ),
);
assert(true, "刷新页面后自动恢复固定模式中的自定义字体");
await persistedPage.close();

const mobile = await context.newPage();
await mobile.setViewportSize({ width: 390, height: 844 });
await mobile.goto(appUrl, { waitUntil: "networkidle" });
await mobile.waitForFunction(
  () =>
    document.querySelector(".project-current strong")?.textContent ===
    "Tracy 发布会",
);
await mobile.locator('input[type="file"]').nth(0).setInputFiles(sampleImage);
await mobile.getByLabel("项目名称").waitFor();
await mobile.getByLabel("项目名称").fill("移动端项目");
await mobile
  .getByRole("button", { name: "创建项目", exact: true })
  .click();
await mobile.waitForFunction(
  () =>
    document.querySelector(".project-current strong")?.textContent ===
    "移动端项目",
);
await mobile.locator(".invitation-stage img").waitFor();
assert(
  (await mobile.locator(".project-library-button").textContent())?.includes("2"),
  "载入新底图会创建新的独立项目",
);
await mobile
  .getByLabel("导入项目配置文件")
  .setInputFiles(completeProjectPath);
await mobile
  .getByText("配置已导入：1 个模式、2 条导出记录")
  .waitFor();
assert(
  (await mobile.locator(".project-current strong").textContent()) ===
    "移动端项目" &&
    (await mobile.locator(".mode-preset").count()) === 1 &&
    (await mobile.getByLabel("邀约文案模板").inputValue()) ===
      "【人名】   您好，欢迎参加本次活动。",
  "新项目可导入配置且保留项目名称、底图与名单",
);
await mobile.getByRole("tab", { name: /导出记录/ }).click();
assert(
  (await mobile.locator(".record-row").count()) === 2,
  "新项目导入后恢复历史导出记录",
);
await mobile.getByRole("tab", { name: "姓名样式" }).click();
await mobile.screenshot({ path: path.join(qaDir, "mobile-editor.png"), fullPage: true });
const mobileOverflow = await mobile.evaluate(
  () => document.documentElement.scrollWidth - window.innerWidth,
);
assert(mobileOverflow <= 1, "移动端编辑器页面没有横向溢出");

assert(pageErrors.length === 0, `浏览器运行期间无控制台错误 (${pageErrors.join("; ")})`);

await browser.close();
console.log(
  JSON.stringify(
    {
      passed: checks.length,
      checks,
      export: exportedPng,
      batchZipBytes: zipStat.size,
      screenshots: [
        ".qa/desktop-empty.png",
        ".qa/desktop-editor.png",
        ".qa/mobile-editor.png",
      ],
    },
    null,
    2,
  ),
);
