import {
  AlignCenter,
  Archive,
  ArrowDownToLine,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  ImagePlus,
  Info,
  Lock,
  Minus,
  Move,
  Package,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import JSZip from "jszip";
import {
  ChangeEvent,
  CSSProperties,
  DragEvent,
  KeyboardEvent,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type InvitationImage = {
  url: string;
  blob: Blob;
  fileName: string;
  width: number;
  height: number;
};

type NameStyle = {
  x: number;
  y: number;
  size: number;
  color: string;
  letterSpacing: number;
  glow: boolean;
  glowStrength: number;
  glowColor: string;
  shadow: boolean;
  autoFit: boolean;
};

type Toast = {
  kind: "success" | "error" | "info";
  message: string;
};

type SavedConfig = {
  style: NameStyle;
  zoom: number;
};

type ModePreset = SavedConfig & {
  id: string;
  name: string;
  savedAt: string;
  copyTemplate: string;
};

type ExportRecord = {
  id: string;
  name: string;
  exportedAt: string;
  fileName: string;
};

type SavedProject = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  image: {
    fileName: string;
    width: number;
    height: number;
  };
  style: NameStyle;
  zoom: number;
  fixedMode: boolean;
  namesInput: string;
  activeNameIndex: number;
  copyTemplate: string;
  positionLocked: boolean;
  modePresets: ModePreset[];
  exportRecords: ExportRecord[];
  fontBlob: Blob | null;
  fontName: string;
};

type ProjectImageRecord = {
  projectId: string;
  blob: Blob;
};

type PendingProjectImage = {
  blob: Blob;
  fileName: string;
  width: number;
  height: number;
  previewUrl: string;
  suggestedColor: string;
};

const CONFIG_STORAGE_KEY = "invitation-studio:fixed-config:v1";
const MODE_ARCHIVE_STORAGE_KEY = "invitation-studio:mode-archive:v1";
const COPY_TEMPLATE_STORAGE_KEY = "invitation-studio:copy-template:v1";
const EXPORT_RECORDS_STORAGE_KEY = "invitation-studio:export-records:v1";
const LAST_PROJECT_STORAGE_KEY = "invitation-studio:last-project:v1";
const FONT_DATABASE_NAME = "invitation-studio-assets";
const FONT_DATABASE_STORE = "files";
const FIXED_FONT_KEY = "fixed-font";
const PROJECT_DATABASE_NAME = "invitation-studio-projects";
const PROJECT_DATABASE_STORE = "projects";
const PROJECT_IMAGE_STORE = "project-images";
const NAME_PLACEHOLDER = "【人名】";
const DEFAULT_COPY_TEMPLATE =
  "【人名】，诚邀您拨冗莅临，与我们共赴这场特别的邀约。";

const DEFAULT_STYLE: NameStyle = {
  x: 50,
  y: 63,
  size: 6.4,
  color: "#20241f",
  letterSpacing: 6,
  glow: true,
  glowStrength: 38,
  glowColor: "#d8b873",
  shadow: true,
  autoFit: true,
};

const FONT_STACK =
  '"FZLanTingHeiS-DB-GB", "方正兰亭粗黑简体", "Source Han Sans SC", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';

const COLOR_SWATCHES = [
  "#fffaf0",
  "#20241f",
  "#a9884f",
  "#8b2e32",
  "#365d58",
];

const GLOW_SWATCHES = ["#d8b873", "#fff1c9", "#ffffff", "#9fd6c8"];

function clampZoom(value: number): number {
  return Math.min(2, Math.max(0.5, Math.round(value * 100) / 100));
}

function renderCopyTemplate(template: string, name: string): string {
  return template.replace(
    /[ \t\u3000]*【人名】[ \t\u3000]*/g,
    name.trim(),
  );
}

function createModeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function parseStoredModes(
  value: string | null,
  fallbackCopy = DEFAULT_COPY_TEMPLATE,
): ModePreset[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item, index) => {
      if (!item || typeof item !== "object") return [];
      const candidate = item as Partial<ModePreset>;
      if (
        typeof candidate.name !== "string" ||
        !candidate.style ||
        typeof candidate.style !== "object"
      ) {
        return [];
      }
      return [
        {
          id:
            typeof candidate.id === "string" && candidate.id
              ? candidate.id
              : `stored-${index}`,
          name: candidate.name.trim() || `模式 ${index + 1}`,
          style: { ...DEFAULT_STYLE, ...candidate.style },
          zoom:
            typeof candidate.zoom === "number"
              ? clampZoom(candidate.zoom)
              : 1,
          savedAt:
            typeof candidate.savedAt === "string"
              ? candidate.savedAt
              : new Date(0).toISOString(),
          copyTemplate:
            typeof candidate.copyTemplate === "string"
              ? candidate.copyTemplate
              : fallbackCopy,
        },
      ];
    });
  } catch {
    return [];
  }
}

function parseExportRecords(value: string | null): ExportRecord[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const candidate = item as Partial<ExportRecord>;
        if (
          typeof candidate.id !== "string" ||
          typeof candidate.name !== "string" ||
          !candidate.name.trim()
        ) {
          return [];
        }
        return [
          {
            id: candidate.id,
            name: candidate.name.trim(),
            exportedAt:
              typeof candidate.exportedAt === "string"
                ? candidate.exportedAt
                : new Date(0).toISOString(),
            fileName:
              typeof candidate.fileName === "string"
                ? candidate.fileName
                : `邀请函_${sanitizeFileName(candidate.name)}.png`,
          },
        ];
      })
      .slice(0, 5000);
  } catch {
    return [];
  }
}

function formatExportTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function createExportRecordsWorkbook(
  records: ExportRecord[],
): Promise<Blob> {
  const zip = new JSZip();
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;
  const rootRelationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="导出记录" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;
  const workbookRelationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;
  const rows: string[][] = [
    ["ID", "姓名", "导出时间", "文件名"],
    ...records.map((record) => [
      record.id,
      record.name,
      formatExportTime(record.exportedAt),
      record.fileName,
    ]),
  ];
  const columnNames = ["A", "B", "C", "D"];
  const cells = rows
    .map(
      (row, rowIndex) =>
        `<row r="${rowIndex + 1}">${row
          .map(
            (value, columnIndex) =>
              `<c r="${columnNames[columnIndex]}${rowIndex + 1}" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`,
          )
          .join("")}</row>`,
    )
    .join("");
  const worksheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="12" customWidth="1"/>
    <col min="2" max="2" width="24" customWidth="1"/>
    <col min="3" max="3" width="24" customWidth="1"/>
    <col min="4" max="4" width="34" customWidth="1"/>
  </cols>
  <sheetData>${cells}</sheetData>
</worksheet>`;

  zip.file("[Content_Types].xml", contentTypes);
  zip.file("_rels/.rels", rootRelationships);
  zip.file("xl/workbook.xml", workbook);
  zip.file("xl/_rels/workbook.xml.rels", workbookRelationships);
  zip.file("xl/worksheets/sheet1.xml", worksheet);
  return zip.generateAsync({
    type: "blob",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function openFontDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(FONT_DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(FONT_DATABASE_STORE)) {
        request.result.createObjectStore(FONT_DATABASE_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function openProjectDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(PROJECT_DATABASE_NAME, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(PROJECT_DATABASE_STORE)) {
        request.result.createObjectStore(PROJECT_DATABASE_STORE, {
          keyPath: "id",
        });
      }
      if (!request.result.objectStoreNames.contains(PROJECT_IMAGE_STORE)) {
        request.result.createObjectStore(PROJECT_IMAGE_STORE, {
          keyPath: "projectId",
        });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readSavedProjects(): Promise<SavedProject[]> {
  const database = await openProjectDatabase();
  const projects = await new Promise<SavedProject[]>((resolve, reject) => {
    const transaction = database.transaction(
      PROJECT_DATABASE_STORE,
      "readonly",
    );
    const request = transaction.objectStore(PROJECT_DATABASE_STORE).getAll();
    request.onsuccess = () => resolve(request.result as SavedProject[]);
    request.onerror = () => reject(request.error);
  });
  database.close();
  return projects.sort(
    (left, right) =>
      new Date(right.updatedAt).getTime() -
      new Date(left.updatedAt).getTime(),
  );
}

async function saveProjectRecord(project: SavedProject): Promise<void> {
  const database = await openProjectDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(
      PROJECT_DATABASE_STORE,
      "readwrite",
    );
    transaction.objectStore(PROJECT_DATABASE_STORE).put(project);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}

async function createProjectRecord(
  project: SavedProject,
  imageBlob: Blob,
): Promise<void> {
  const database = await openProjectDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(
      [PROJECT_DATABASE_STORE, PROJECT_IMAGE_STORE],
      "readwrite",
    );
    transaction.objectStore(PROJECT_DATABASE_STORE).put(project);
    transaction.objectStore(PROJECT_IMAGE_STORE).put({
      projectId: project.id,
      blob: imageBlob,
    } satisfies ProjectImageRecord);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}

async function readProjectImage(projectId: string): Promise<Blob | null> {
  const database = await openProjectDatabase();
  const imageRecord = await new Promise<ProjectImageRecord | undefined>(
    (resolve, reject) => {
      const transaction = database.transaction(
        PROJECT_IMAGE_STORE,
        "readonly",
      );
      const request = transaction
        .objectStore(PROJECT_IMAGE_STORE)
        .get(projectId);
      request.onsuccess = () =>
        resolve(request.result as ProjectImageRecord | undefined);
      request.onerror = () => reject(request.error);
    },
  );
  database.close();
  return imageRecord?.blob ?? null;
}

async function storeFixedFont(file: File): Promise<void> {
  const database = await openFontDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(FONT_DATABASE_STORE, "readwrite");
    transaction.objectStore(FONT_DATABASE_STORE).put(file, FIXED_FONT_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}

async function readFixedFont(): Promise<File | null> {
  const database = await openFontDatabase();
  const file = await new Promise<File | Blob | null>((resolve, reject) => {
    const transaction = database.transaction(FONT_DATABASE_STORE, "readonly");
    const request = transaction
      .objectStore(FONT_DATABASE_STORE)
      .get(FIXED_FONT_KEY);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
  });
  database.close();
  if (!file) return null;
  return file instanceof File
    ? file
    : new File([file], "fixed-font.bin", { type: file.type });
}

function parseNames(value: string): string[] {
  return value
    .split(/[\n,，;；]+/)
    .map((name) => name.trim())
    .filter(Boolean);
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function sanitizeFileName(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, "_").slice(0, 80);
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type = "image/png",
  quality = 1,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("图片生成失败"))),
      type,
      quality,
    );
  });
}

function measureSpacedText(
  context: CanvasRenderingContext2D,
  text: string,
  spacing: number,
): number {
  const chars = Array.from(text);
  return (
    chars.reduce((sum, char) => sum + context.measureText(char).width, 0) +
    spacing * Math.max(chars.length - 1, 0)
  );
}

function fillSpacedText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  spacing: number,
) {
  const chars = Array.from(text);
  if (spacing <= 0.01) {
    context.textAlign = "center";
    context.fillText(text, x, y);
    return;
  }

  const totalWidth = measureSpacedText(context, text, spacing);
  let cursor = x - totalWidth / 2;
  context.textAlign = "left";
  for (const char of chars) {
    context.fillText(char, cursor, y);
    cursor += context.measureText(char).width + spacing;
  }
}

function suggestContrastColor(
  source: HTMLImageElement,
  xPercent: number,
  yPercent: number,
): string {
  const width = Math.min(360, source.naturalWidth);
  const height = Math.max(
    1,
    Math.round((width * source.naturalHeight) / source.naturalWidth),
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return "#20241f";

  context.drawImage(source, 0, 0, width, height);
  const centerX = (width * xPercent) / 100;
  const centerY = (height * yPercent) / 100;
  const sampleWidth = Math.max(24, Math.min(220, width * 0.46));
  const sampleHeight = Math.max(16, Math.min(72, height * 0.08));
  const startX = Math.max(0, Math.floor(centerX - sampleWidth / 2));
  const startY = Math.max(0, Math.floor(centerY - sampleHeight / 2));
  const endX = Math.min(width, Math.ceil(centerX + sampleWidth / 2));
  const endY = Math.min(height, Math.ceil(centerY + sampleHeight / 2));
  const pixels = context.getImageData(
    startX,
    startY,
    Math.max(1, endX - startX),
    Math.max(1, endY - startY),
  ).data;

  let luminanceTotal = 0;
  let samples = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    if (pixels[index + 3] < 160) continue;
    luminanceTotal +=
      pixels[index] * 0.2126 +
      pixels[index + 1] * 0.7152 +
      pixels[index + 2] * 0.0722;
    samples += 1;
  }

  return samples && luminanceTotal / samples > 140 ? "#20241f" : "#fffaf0";
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("邀请函底图读取失败"));
    element.src = url;
  });
}

function buildNameTextShadow(style: NameStyle): string {
  const shadows: string[] = [];
  if (style.glow) {
    const glow = style.glowStrength / 100;
    shadows.push(
      `0 0 ${0.06 + glow * 0.1}em ${style.glowColor}`,
      `0 0 ${0.14 + glow * 0.3}em ${style.glowColor}`,
    );
  }
  if (style.shadow) {
    shadows.push("0 0.08em 0.22em rgba(8, 12, 10, 0.45)");
  }
  return shadows.length ? shadows.join(", ") : "none";
}

function getAutoFitLengthScale(name: string): number {
  const characterCount = Array.from(name.replace(/\s+/g, "")).length;
  if (characterCount <= 4) return 1;
  if (characterCount <= 8) {
    return 1 - (characterCount - 4) * 0.025;
  }
  return Math.max(0.7, 0.9 - (characterCount - 8) * 0.035);
}

async function renderInvitation(
  image: InvitationImage,
  name: string,
  style: NameStyle,
  fontFamily: string,
): Promise<Blob> {
  await document.fonts.ready;

  const source = await loadImageElement(image.url);

  const canvas = document.createElement("canvas");
  canvas.width = source.naturalWidth;
  canvas.height = source.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前浏览器不支持图片导出");

  context.drawImage(source, 0, 0, canvas.width, canvas.height);

  const autoFitScale = style.autoFit ? getAutoFitLengthScale(name) : 1;
  let fontSize = (canvas.width * style.size * autoFitScale) / 100;
  const letterSpacing = (fontSize * style.letterSpacing) / 100;
  context.font = `700 ${fontSize}px ${fontFamily}`;
  const maxWidth = canvas.width * 0.82;
  const measuredWidth = measureSpacedText(context, name, letterSpacing);

  if (style.autoFit && measuredWidth > maxWidth) {
    const ratio = maxWidth / measuredWidth;
    fontSize *= ratio;
  }

  const finalSpacing = (fontSize * style.letterSpacing) / 100;
  context.font = `700 ${fontSize}px ${fontFamily}`;
  context.textBaseline = "middle";
  const textX = (canvas.width * style.x) / 100;
  const textY = (canvas.height * style.y) / 100;

  if (style.glow) {
    context.save();
    context.fillStyle = style.glowColor;
    context.shadowColor = style.glowColor;
    context.shadowBlur =
      fontSize * (0.12 + (style.glowStrength / 100) * 0.42);
    fillSpacedText(context, name, textX, textY, finalSpacing);
    context.restore();
  }

  context.save();
  context.fillStyle = style.color;
  if (style.shadow) {
    context.shadowColor = "rgba(8, 12, 10, 0.34)";
    context.shadowBlur = fontSize * 0.2;
    context.shadowOffsetY = fontSize * 0.06;
  }
  fillSpacedText(context, name, textX, textY, finalSpacing);
  context.restore();

  return canvasToBlob(canvas);
}

function parseCsvLine(line: string): string[] {
  const values: string[] = [];
  let current = "";
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"' && line[index + 1] === '"' && quoted) {
      current += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      values.push(current.trim());
      current = "";
    } else {
      current += character;
    }
  }
  values.push(current.trim());
  return values;
}

async function extractNamesFromWorkbook(file: File): Promise<string[]> {
  const buffer = await file.arrayBuffer();
  let rows: string[][] = [];

  if (file.name.toLowerCase().endsWith(".csv")) {
    const text = new TextDecoder("utf-8").decode(buffer);
    rows = text
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map(parseCsvLine);
  } else {
    const { readSheet } = await import("read-excel-file/browser");
    const sheetRows = await readSheet(file);
    rows = sheetRows.map((row) =>
      row.map((value) => String(value ?? "").trim()),
    );
  }

  if (!rows.length) return [];

  const columnCount = Math.max(...rows.map((row) => row.length));
  let bestColumn = 0;
  let bestScore = -1;

  for (let column = 0; column < columnCount; column += 1) {
    const values = rows
      .map((row) => String(row[column] ?? "").trim())
      .filter(Boolean);
    const readable = values.filter(
      (value) =>
        value.length <= 40 &&
        !/^(序号|编号|no\.?|id)$/i.test(value) &&
        !/^\d+([.,]\d+)?$/.test(value),
    );
    const score = readable.length * 2 + (values.length ? 1 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestColumn = column;
    }
  }

  const names = rows
    .map((row) => String(row[bestColumn] ?? "").trim())
    .filter(Boolean)
    .filter((value) => !/^(姓名|名字|name|guest|recipient|嘉宾)$/i.test(value))
    .filter((value) => value.length <= 40);

  return Array.from(new Set(names));
}

async function createNameTemplate(): Promise<Blob> {
  const zip = new JSZip();
  const contextTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;
  const rootRelationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="邀请名单" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;
  const workbookRelationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;
  const names = ["姓名", "张三", "李四", "王五"];
  const cells = names
    .map(
      (name, index) =>
        `<row r="${index + 1}"><c r="A${index + 1}" t="inlineStr"><is><t>${name}</t></is></c></row>`,
    )
    .join("");
  const worksheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols><col min="1" max="1" width="24" customWidth="1"/></cols>
  <sheetData>${cells}</sheetData>
</worksheet>`;

  zip.file("[Content_Types].xml", contextTypes);
  zip.file("_rels/.rels", rootRelationships);
  zip.file("xl/workbook.xml", workbook);
  zip.file("xl/_rels/workbook.xml.rels", workbookRelationships);
  zip.file("xl/worksheets/sheet1.xml", worksheet);
  return zip.generateAsync({
    type: "blob",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function App() {
  const [image, setImage] = useState<InvitationImage | null>(null);
  const [namesInput, setNamesInput] = useState("");
  const [activeNameIndex, setActiveNameIndex] = useState(0);
  const [style, setStyle] = useState<NameStyle>(DEFAULT_STYLE);
  const [sidebarTab, setSidebarTab] = useState<
    "style" | "names" | "records"
  >("style");
  const [customFontLoaded, setCustomFontLoaded] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isCopyingImage, setIsCopyingImage] = useState(false);
  const [exportProgress, setExportProgress] = useState("");
  const [quickName, setQuickName] = useState("");
  const [fontVersion, setFontVersion] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [fixedMode, setFixedMode] = useState(false);
  const [configReady, setConfigReady] = useState(false);
  const [modePresets, setModePresets] = useState<ModePreset[]>([]);
  const [modeName, setModeName] = useState("");
  const [exportRecords, setExportRecords] = useState<ExportRecord[]>([]);
  const [copyTemplate, setCopyTemplate] = useState(DEFAULT_COPY_TEMPLATE);
  const [positionLocked, setPositionLocked] = useState(false);
  const [customFontBlob, setCustomFontBlob] = useState<Blob | null>(null);
  const [customFontName, setCustomFontName] = useState("");
  const [projects, setProjects] = useState<SavedProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeProjectName, setActiveProjectName] = useState("");
  const [activeProjectCreatedAt, setActiveProjectCreatedAt] = useState("");
  const [projectLibraryOpen, setProjectLibraryOpen] = useState(false);
  const [pendingProjectImage, setPendingProjectImage] =
    useState<PendingProjectImage | null>(null);
  const [projectNameDraft, setProjectNameDraft] = useState("");
  const [projectSaveStatus, setProjectSaveStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [recordPreviewName, setRecordPreviewName] = useState<string | null>(
    null,
  );
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const fontInputRef = useRef<HTMLInputElement>(null);
  const projectConfigInputRef = useRef<HTMLInputElement>(null);
  const stageCardRef = useRef<HTMLDivElement>(null);
  const previousObjectUrl = useRef<string | null>(null);
  const loadedFontFace = useRef<FontFace | null>(null);
  const activeFontUrl = useRef<string | null>(null);
  const fontHydrationStarted = useRef(false);
  const hydratingProject = useRef(false);
  const pendingProjectUrl = useRef<string | null>(null);

  const names = useMemo(() => parseNames(namesInput), [namesInput]);
  const activeName =
    recordPreviewName ?? names[activeNameIndex] ?? (names.length ? names[0] : "");
  const renderedCopy = activeName
    ? renderCopyTemplate(copyTemplate, activeName)
    : "";
  const fontFamily = customFontLoaded
    ? '"InvitationCustomFont", "Microsoft YaHei", sans-serif'
    : FONT_STACK;

  const activateFontSource = async (blob: Blob, fileName = "") => {
    const fontUrl = URL.createObjectURL(blob);
    const face = new FontFace("InvitationCustomFont", `url("${fontUrl}")`);
    try {
      await face.load();
      if (loadedFontFace.current) {
        document.fonts.delete(loadedFontFace.current);
      }
      if (activeFontUrl.current) {
        URL.revokeObjectURL(activeFontUrl.current);
      }
      document.fonts.add(face);
      loadedFontFace.current = face;
      activeFontUrl.current = fontUrl;
      setCustomFontLoaded(true);
      setCustomFontBlob(blob);
      setCustomFontName(fileName);
      setFontVersion((value) => value + 1);
    } catch (error) {
      URL.revokeObjectURL(fontUrl);
      throw error;
    }
  };

  const deactivateCustomFont = () => {
    if (loadedFontFace.current) {
      document.fonts.delete(loadedFontFace.current);
      loadedFontFace.current = null;
    }
    if (activeFontUrl.current) {
      URL.revokeObjectURL(activeFontUrl.current);
      activeFontUrl.current = null;
    }
    setCustomFontLoaded(false);
    setCustomFontBlob(null);
    setCustomFontName("");
    setFontVersion((value) => value + 1);
  };

  useEffect(() => {
    if (activeNameIndex >= names.length) {
      setActiveNameIndex(Math.max(names.length - 1, 0));
    }
  }, [activeNameIndex, names.length]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CONFIG_STORAGE_KEY);
      if (saved) {
        const config = JSON.parse(saved) as Partial<SavedConfig>;
        if (config.style && typeof config.style === "object") {
          setStyle({ ...DEFAULT_STYLE, ...config.style });
        }
        if (typeof config.zoom === "number") {
          setZoom(clampZoom(config.zoom));
        }
        setFixedMode(true);
        if (!fontHydrationStarted.current) {
          fontHydrationStarted.current = true;
          void readFixedFont()
            .then((fontFile) => {
              if (fontFile) return activateFontSource(fontFile);
            })
            .catch(() => undefined);
        }
      }
    } catch {
      try {
        window.localStorage.removeItem(CONFIG_STORAGE_KEY);
      } catch {
        // Browsers can disable local storage; the editor still works without it.
      }
    } finally {
      setConfigReady(true);
    }
  }, []);

  useEffect(() => {
    try {
      const savedCopy = window.localStorage.getItem(COPY_TEMPLATE_STORAGE_KEY);
      setModePresets(
        parseStoredModes(
          window.localStorage.getItem(MODE_ARCHIVE_STORAGE_KEY),
          savedCopy ?? DEFAULT_COPY_TEMPLATE,
        ),
      );
      setExportRecords(
        parseExportRecords(
          window.localStorage.getItem(EXPORT_RECORDS_STORAGE_KEY),
        ),
      );
      if (savedCopy !== null) setCopyTemplate(savedCopy);
    } catch {
      // The editor remains usable when browser storage is unavailable.
    }
  }, []);

  useEffect(() => {
    if (!configReady || !fixedMode) return;
    const timer = window.setTimeout(() => {
      const config: SavedConfig = { style, zoom };
      try {
        window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
      } catch {
        setFixedMode(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [configReady, fixedMode, style, zoom]);

  useEffect(() => {
    return () => {
      if (previousObjectUrl.current) {
        URL.revokeObjectURL(previousObjectUrl.current);
      }
      if (activeFontUrl.current) {
        URL.revokeObjectURL(activeFontUrl.current);
      }
    };
  }, []);

  useEffect(() => {
    const stageCard = stageCardRef.current;
    if (!stageCard) return;
    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const direction = event.deltaY < 0 ? 0.1 : -0.1;
      setZoom((current) => clampZoom(current + direction));
    };
    stageCard.addEventListener("wheel", handleWheel, { passive: false });
    return () => stageCard.removeEventListener("wheel", handleWheel);
  }, []);

  const showToast = (message: string, kind: Toast["kind"] = "info") => {
    setToast({ message, kind });
  };

  const updateCopyTemplate = (value: string) => {
    setCopyTemplate(value);
    try {
      window.localStorage.setItem(COPY_TEMPLATE_STORAGE_KEY, value);
    } catch {
      // Keep the current copy available for this editing session.
    }
  };

  const buildProjectSnapshot = (): SavedProject | null => {
    if (!activeProjectId || !image || !activeProjectCreatedAt) return null;
    return {
      id: activeProjectId,
      name: activeProjectName,
      createdAt: activeProjectCreatedAt,
      updatedAt: new Date().toISOString(),
      image: {
        fileName: image.fileName,
        width: image.width,
        height: image.height,
      },
      style: { ...style },
      zoom,
      fixedMode,
      namesInput,
      activeNameIndex,
      copyTemplate,
      positionLocked,
      modePresets,
      exportRecords,
      fontBlob: customFontBlob,
      fontName: customFontName,
    };
  };

  const persistCurrentProject = async (
    overrides: Partial<
      Pick<
        SavedProject,
        | "style"
        | "zoom"
        | "fixedMode"
        | "copyTemplate"
        | "positionLocked"
        | "modePresets"
        | "exportRecords"
      >
    > = {},
  ) => {
    const baseProject = buildProjectSnapshot();
    const project = baseProject ? { ...baseProject, ...overrides } : null;
    if (!project) return;
    setProjectSaveStatus("saving");
    try {
      await saveProjectRecord(project);
      setProjects((current) =>
        [
          project,
          ...current.filter((item) => item.id !== project.id),
        ].sort(
          (left, right) =>
            new Date(right.updatedAt).getTime() -
            new Date(left.updatedAt).getTime(),
        ),
      );
      setProjectSaveStatus("saved");
    } catch {
      setProjectSaveStatus("error");
      throw new Error("项目自动保存失败");
    }
  };

  const openProject = async (project: SavedProject, notify = true) => {
    if (activeProjectId && activeProjectId !== project.id) {
      try {
        await persistCurrentProject();
      } catch {
        // Continue opening the selected project while keeping the save error visible.
      }
    }

    const imageBlob = await readProjectImage(project.id);
    if (!imageBlob) {
      showToast("项目底图丢失，无法打开", "error");
      return;
    }

    hydratingProject.current = true;
    if (previousObjectUrl.current) {
      URL.revokeObjectURL(previousObjectUrl.current);
    }
    const imageUrl = URL.createObjectURL(imageBlob);
    previousObjectUrl.current = imageUrl;
    setImage({
      url: imageUrl,
      blob: imageBlob,
      fileName: project.image.fileName,
      width: project.image.width,
      height: project.image.height,
    });
    setStyle({ ...DEFAULT_STYLE, ...project.style });
    setZoom(clampZoom(project.zoom));
    setFixedMode(project.fixedMode);
    setNamesInput(project.namesInput);
    setActiveNameIndex(
      Math.min(
        project.activeNameIndex,
        Math.max(parseNames(project.namesInput).length - 1, 0),
      ),
    );
    setCopyTemplate(project.copyTemplate);
    setPositionLocked(Boolean(project.positionLocked));
    setModePresets(project.modePresets);
    setExportRecords(project.exportRecords);
    setActiveProjectId(project.id);
    setActiveProjectName(project.name);
    setActiveProjectCreatedAt(project.createdAt);
    setProjectLibraryOpen(false);
    setSidebarTab("style");
    setQuickName("");
    setRecordPreviewName(null);
    setSelectedRecordId(null);
    setProjectSaveStatus("saved");
    try {
      window.localStorage.setItem(LAST_PROJECT_STORAGE_KEY, project.id);
    } catch {
      // The project can still be opened manually from the local project library.
    }

    try {
      if (project.fontBlob) {
        await activateFontSource(project.fontBlob, project.fontName);
      } else {
        deactivateCustomFont();
      }
    } catch {
      showToast("项目已打开，但自定义字体恢复失败", "error");
    }

    window.requestAnimationFrame(() => {
      hydratingProject.current = false;
    });
    if (notify) showToast(`已打开项目「${project.name}」`, "success");
  };

  const createProjectFromPending = async () => {
    if (!pendingProjectImage) return;
    const name = projectNameDraft.trim();
    if (!name) {
      showToast("请输入项目名称", "error");
      return;
    }

    const now = new Date().toISOString();
    const isFirstProject = !activeProjectId && projects.length === 0;
    const seedStyle = isFirstProject ? style : DEFAULT_STYLE;
    const nextStyle = {
      ...seedStyle,
      color:
        isFirstProject && fixedMode
          ? style.color
          : pendingProjectImage.suggestedColor,
    };
    const project: SavedProject = {
      id: createModeId(),
      name,
      createdAt: now,
      updatedAt: now,
      image: {
        fileName: pendingProjectImage.fileName,
        width: pendingProjectImage.width,
        height: pendingProjectImage.height,
      },
      style: nextStyle,
      zoom: isFirstProject ? zoom : 1,
      fixedMode: isFirstProject ? fixedMode : false,
      namesInput: isFirstProject ? namesInput : "",
      activeNameIndex: isFirstProject ? activeNameIndex : 0,
      copyTemplate: isFirstProject ? copyTemplate : DEFAULT_COPY_TEMPLATE,
      positionLocked: isFirstProject ? positionLocked : false,
      modePresets: isFirstProject ? modePresets : [],
      exportRecords: isFirstProject ? exportRecords : [],
      fontBlob: isFirstProject ? customFontBlob : null,
      fontName: isFirstProject ? customFontName : "",
    };

    try {
      if (activeProjectId) await persistCurrentProject();
      await createProjectRecord(project, pendingProjectImage.blob);
      hydratingProject.current = true;
      const imageUrl = URL.createObjectURL(pendingProjectImage.blob);
      if (previousObjectUrl.current) {
        URL.revokeObjectURL(previousObjectUrl.current);
      }
      previousObjectUrl.current = imageUrl;
      setProjects((current) => [
        project,
        ...current.filter((item) => item.id !== project.id),
      ]);
      setImage({
        url: imageUrl,
        blob: pendingProjectImage.blob,
        fileName: project.image.fileName,
        width: project.image.width,
        height: project.image.height,
      });
      setStyle(nextStyle);
      setZoom(project.zoom);
      setFixedMode(project.fixedMode);
      setNamesInput(project.namesInput);
      setActiveNameIndex(project.activeNameIndex);
      setCopyTemplate(project.copyTemplate);
      setPositionLocked(project.positionLocked);
      setModePresets(project.modePresets);
      setExportRecords(project.exportRecords);
      setActiveProjectId(project.id);
      setActiveProjectName(project.name);
      setActiveProjectCreatedAt(project.createdAt);
      setProjectSaveStatus("saved");
      setProjectLibraryOpen(false);
      setSidebarTab("style");
      setRecordPreviewName(null);
      setSelectedRecordId(null);
      setPendingProjectImage(null);
      setProjectNameDraft("");
      if (!isFirstProject) deactivateCustomFont();
      try {
        window.localStorage.setItem(LAST_PROJECT_STORAGE_KEY, project.id);
      } catch {
        // The project remains available in the local project library.
      }
      window.requestAnimationFrame(() => {
        hydratingProject.current = false;
      });
      showToast(`项目「${project.name}」已创建并保存`, "success");
    } catch {
      hydratingProject.current = false;
      showToast("项目创建失败，请检查浏览器本地存储权限", "error");
    }
  };

  const loadImageFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      showToast("请选择 JPG、PNG 或 WEBP 图片", "error");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      showToast("图片不能超过 20 MB", "error");
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const element = new Image();
    element.onload = () => {
      if (pendingProjectUrl.current) {
        URL.revokeObjectURL(pendingProjectUrl.current);
      }
      pendingProjectUrl.current = objectUrl;
      const suggestedColor = fixedMode
        ? style.color
        : suggestContrastColor(element, style.x, style.y);
      setPendingProjectImage({
        blob: file,
        fileName: file.name,
        width: element.naturalWidth,
        height: element.naturalHeight,
        previewUrl: objectUrl,
        suggestedColor,
      });
      setProjectLibraryOpen(false);
      setProjectNameDraft(file.name.replace(/\.[^.]+$/, "").trim());
      showToast("底图已载入，请为项目命名", "info");
    };
    element.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      showToast("图片读取失败，请尝试其他文件", "error");
    };
    element.src = objectUrl;
  };

  const handleImageInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) loadImageFile(file);
    event.target.value = "";
  };

  const handleImageDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingImage(false);
    const file = event.dataTransfer.files?.[0];
    if (file) loadImageFile(file);
  };

  useEffect(() => {
    if (!pendingProjectImage) return;
    return () => {
      URL.revokeObjectURL(pendingProjectImage.previewUrl);
      if (pendingProjectUrl.current === pendingProjectImage.previewUrl) {
        pendingProjectUrl.current = null;
      }
    };
  }, [pendingProjectImage]);

  useEffect(() => {
    let cancelled = false;
    void readSavedProjects()
      .then(async (savedProjects) => {
        if (cancelled) return;
        setProjects(savedProjects);
        if (!savedProjects.length) return;
        let lastProjectId: string | null = null;
        try {
          lastProjectId = window.localStorage.getItem(LAST_PROJECT_STORAGE_KEY);
        } catch {
          // Fall back to the most recently updated project.
        }
        const target =
          savedProjects.find((project) => project.id === lastProjectId) ??
          savedProjects[0];
        await openProject(target, false);
      })
      .catch(() => {
        if (!cancelled) {
          showToast("本地项目库读取失败，仍可创建新项目", "error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeProjectId || !image || hydratingProject.current) return;
    const timer = window.setTimeout(() => {
      void persistCurrentProject().catch(() => undefined);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [
    activeProjectId,
    activeProjectName,
    activeProjectCreatedAt,
    image,
    style,
    zoom,
    fixedMode,
    namesInput,
    activeNameIndex,
    copyTemplate,
    positionLocked,
    modePresets,
    exportRecords,
    customFontBlob,
    customFontName,
  ]);

  useEffect(() => {
    const flushProject = () => {
      const project = buildProjectSnapshot();
      if (!project) return;
      void saveProjectRecord(project).catch(() => undefined);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushProject();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", flushProject);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", flushProject);
    };
  }, [
    activeProjectId,
    activeProjectName,
    activeProjectCreatedAt,
    image,
    style,
    zoom,
    fixedMode,
    namesInput,
    activeNameIndex,
    copyTemplate,
    positionLocked,
    modePresets,
    exportRecords,
    customFontBlob,
    customFontName,
  ]);

  const handleExcelImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const importedNames = await extractNamesFromWorkbook(file);
      if (!importedNames.length) {
        showToast("没有在表格中识别到姓名，请检查文件内容", "error");
        return;
      }
      const merged = Array.from(
        new Set([...names, ...importedNames].map((name) => name.trim())),
      );
      setNamesInput(merged.join("\n"));
      setActiveNameIndex(0);
      setRecordPreviewName(null);
      setSelectedRecordId(null);
      setSidebarTab("names");
      showToast(`已导入 ${importedNames.length} 个姓名`, "success");
    } catch {
      showToast("Excel 解析失败，请使用 .xlsx、.xls 或 .csv 文件", "error");
    }
  };

  const handleFontImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      await activateFontSource(file, file.name);
      try {
        await storeFixedFont(file);
      } catch {
        // The font still works for this session when persistent storage is unavailable.
      }
      showToast("自定义字体已载入", "success");
    } catch {
      showToast("字体载入失败，请尝试 TTF、OTF、WOFF 或 WOFF2", "error");
    }
  };

  const downloadTemplate = async () => {
    try {
      const template = await createNameTemplate();
      downloadBlob(template, "邀请函名单模板.xlsx");
    } catch {
      showToast("模板生成失败，请稍后重试", "error");
    }
  };

  const downloadExportRecords = async () => {
    if (!exportRecords.length) return;
    try {
      const workbook = await createExportRecordsWorkbook(exportRecords);
      downloadBlob(workbook, `邀请函导出记录_${exportRecords.length}条.xlsx`);
      showToast(`已下载 ${exportRecords.length} 条导出记录`, "success");
    } catch {
      showToast("导出记录表格生成失败，请重试", "error");
    }
  };

  const addQuickName = () => {
    const value = quickName.trim();
    if (!value) return;
    setNamesInput((current) =>
      current.trim() ? `${current.trim()}\n${value}` : value,
    );
    setActiveNameIndex(names.length);
    setRecordPreviewName(null);
    setSelectedRecordId(null);
    setQuickName("");
    setSidebarTab("names");
  };

  const applySmartColor = async () => {
    if (!image) return;
    try {
      const source = await loadImageElement(image.url);
      updateStyle("color", suggestContrastColor(source, style.x, style.y));
      showToast("已根据当前位置适配姓名颜色", "success");
    } catch {
      showToast("未能读取当前位置的底色", "error");
    }
  };

  const removeName = (index: number) => {
    const next = names.filter((_, nameIndex) => nameIndex !== index);
    setNamesInput(next.join("\n"));
    setActiveNameIndex((current) =>
      Math.min(current, Math.max(next.length - 1, 0)),
    );
    setRecordPreviewName(null);
    setSelectedRecordId(null);
  };

  const addExportRecord = (name: string, fileName: string) => {
    const nextNumber =
      exportRecords.reduce(
        (maximum, record) =>
          Math.max(maximum, Number.parseInt(record.id, 10) || 0),
        0,
      ) + 1;
    const record: ExportRecord = {
      id: String(nextNumber).padStart(3, "0"),
      name,
      exportedAt: new Date().toISOString(),
      fileName,
    };
    const next = [record, ...exportRecords].slice(0, 5000);
    let persisted = true;
    try {
      window.localStorage.setItem(
        EXPORT_RECORDS_STORAGE_KEY,
        JSON.stringify(next),
      );
    } catch {
      persisted = false;
    }
    setExportRecords(next);
    return { record, persisted, next };
  };

  const restoreExportRecord = (record: ExportRecord) => {
    const nameIndex = names.findIndex((name) => name === record.name);
    if (nameIndex >= 0) setActiveNameIndex(nameIndex);
    setRecordPreviewName(record.name);
    setSelectedRecordId(record.id);
    showToast(`已恢复记录 #${record.id}：${record.name}`, "success");
  };

  const copyCurrentInvitationImage = async () => {
    if (!image || !activeName || isCopyingImage) return;
    setIsCopyingImage(true);
    showToast("正在复制当前邀请函图片…", "info");
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
        throw new Error("当前浏览器不支持图片剪贴板");
      }
      const pngPromise = renderInvitation(image, activeName, style, fontFamily);
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": pngPromise }),
      ]);
      const fileName = `邀请函_${sanitizeFileName(activeName)}.png`;
      const { record, persisted, next } = addExportRecord(
        activeName,
        fileName,
      );
      try {
        await persistCurrentProject({ exportRecords: next });
      } catch {
        // The normal autosave will retry on the next project change.
      }
      showToast(
        persisted
          ? `邀请函图片已复制，并登记 #${record.id} ${activeName}`
          : `邀请函图片已复制，记录 #${record.id} 未能持久保存`,
        "success",
      );
    } catch (error) {
      showToast(
        error instanceof Error
          ? `复制失败：${error.message}`
          : "复制失败，请允许剪贴板权限后重试",
        "error",
      );
    } finally {
      setIsCopyingImage(false);
    }
  };

  const exportCurrent = async () => {
    if (!image || !activeName) return;
    const fileName = `邀请函_${sanitizeFileName(activeName)}.png`;
    setIsExporting(true);
    setExportProgress("正在生成高清邀请函…");
    try {
      const blob = await renderInvitation(
        image,
        activeName,
        style,
        fontFamily,
      );
      downloadBlob(blob, fileName);
      const { record, persisted, next } = addExportRecord(activeName, fileName);
      try {
        await persistCurrentProject({ exportRecords: next });
      } catch {
        // The export record remains visible and can be retried by the next autosave.
      }
      showToast(
        persisted
          ? `邀请函已导出，已登记 #${record.id} ${activeName}`
          : `邀请函已导出，记录 #${record.id} 未能持久保存`,
        "success",
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "导出失败，请重试",
        "error",
      );
    } finally {
      setIsExporting(false);
      setExportProgress("");
    }
  };

  const exportAll = async () => {
    if (!image || !names.length) return;
    setIsExporting(true);
    try {
      const zip = new JSZip();
      const usedNames = new Map<string, number>();

      for (let index = 0; index < names.length; index += 1) {
        const name = names[index];
        setExportProgress(`正在生成 ${index + 1} / ${names.length}`);
        const blob = await renderInvitation(image, name, style, fontFamily);
        const safeName = sanitizeFileName(name);
        const duplicateIndex = (usedNames.get(safeName) ?? 0) + 1;
        usedNames.set(safeName, duplicateIndex);
        const suffix = duplicateIndex > 1 ? `_${duplicateIndex}` : "";
        zip.file(`邀请函_${safeName}${suffix}.png`, blob);
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      }

      setExportProgress("正在打包文件…");
      const zipBlob = await zip.generateAsync({ type: "blob" });
      downloadBlob(zipBlob, `邀请函_${names.length}份.zip`);
      try {
        await persistCurrentProject();
      } catch {
        // The normal autosave will retry on the next project change.
      }
      showToast(`已导出 ${names.length} 份邀请函`, "success");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "批量导出失败，请重试",
        "error",
      );
    } finally {
      setIsExporting(false);
      setExportProgress("");
    }
  };

  const updateStyle = <K extends keyof NameStyle>(
    key: K,
    value: NameStyle[K],
  ) => {
    setStyle((current) => ({ ...current, [key]: value }));
  };

  const changeZoom = (value: number) => {
    setZoom(clampZoom(value));
  };

  const togglePositionLock = () => {
    const next = !positionLocked;
    setPositionLocked(next);
    showToast(next ? "姓名位置已锁定" : "姓名位置已解锁", "success");
  };

  const toggleFixedMode = () => {
    if (fixedMode) {
      window.localStorage.removeItem(CONFIG_STORAGE_KEY);
      setFixedMode(false);
      showToast("已取消固定，当前样式保持不变");
      return;
    }

    try {
      const config: SavedConfig = { style, zoom };
      window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
      setFixedMode(true);
      showToast("当前模式已固定，后续修改会自动保存", "success");
    } catch {
      showToast("配置保存失败，请检查浏览器存储权限", "error");
    }
  };

  const restoreDefaultStyle = () => {
    setStyle(DEFAULT_STYLE);
    setZoom(1);
    showToast("已恢复默认模式");
  };

  const saveModePreset = () => {
    const fallbackName = `模式 ${modePresets.length + 1}`;
    const name = modeName.trim() || fallbackName;
    const existing = modePresets.find(
      (preset) => preset.name.toLowerCase() === name.toLowerCase(),
    );
    const preset: ModePreset = {
      id: existing?.id ?? createModeId(),
      name,
      style: { ...style },
      zoom,
      savedAt: new Date().toISOString(),
      copyTemplate,
    };
    const next = existing
      ? modePresets.map((item) => (item.id === existing.id ? preset : item))
      : [preset, ...modePresets].slice(0, 20);

    try {
      window.localStorage.setItem(
        MODE_ARCHIVE_STORAGE_KEY,
        JSON.stringify(next),
      );
      setModePresets(next);
      setModeName("");
      showToast(existing ? `已更新模式「${name}」` : `已保存模式「${name}」`, "success");
    } catch {
      showToast("模式存档保存失败，请检查浏览器存储权限", "error");
    }
  };

  const downloadProjectConfig = () => {
    const exportedAt = new Date();
    const payload = {
      app: "qijian-invitation-studio",
      kind: "project-config",
      version: 2,
      exportedAt: exportedAt.toISOString(),
      currentTextStyle: { ...style, zoom, positionLocked },
      fixedMode,
      copyTemplate,
      modeArchive: modePresets,
      exportRecords,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const date = exportedAt.toISOString().slice(0, 10);
    downloadBlob(blob, `启笺_项目配置_${date}.json`);
    showToast(
      `已保存项目配置：${modePresets.length} 个模式、${exportRecords.length} 条导出记录`,
      "success",
    );
  };

  const handleProjectConfigImport = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!activeProjectId) {
      showToast("请先新建并打开一个项目，再导入配置", "error");
      return;
    }

    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      const importedCopy =
        typeof parsed.copyTemplate === "string"
          ? parsed.copyTemplate
          : copyTemplate;
      let nextStyle = style;
      let nextZoom = zoom;
      let nextPositionLocked = positionLocked;
      let nextFixedMode = fixedMode;
      let nextModes: ModePreset[];
      let nextRecords: ExportRecord[];

      if (parsed.kind === "project-config") {
        const currentTextStyle =
          parsed.currentTextStyle &&
          typeof parsed.currentTextStyle === "object"
            ? (parsed.currentTextStyle as Partial<
                NameStyle & { zoom: number; positionLocked: boolean }
              >)
            : null;
        if (currentTextStyle) {
          const {
            zoom: importedZoom,
            positionLocked: importedPositionLocked,
            ...importedStyle
          } = currentTextStyle;
          nextStyle = { ...DEFAULT_STYLE, ...importedStyle };
          if (typeof importedZoom === "number") {
            nextZoom = clampZoom(importedZoom);
          }
          if (typeof importedPositionLocked === "boolean") {
            nextPositionLocked = importedPositionLocked;
          }
        }
        nextFixedMode = Boolean(parsed.fixedMode);
        nextModes = parseStoredModes(
          JSON.stringify(parsed.modeArchive ?? []),
          importedCopy,
        );
        nextRecords = parseExportRecords(
          JSON.stringify(parsed.exportRecords ?? []),
        );
      } else if (parsed.kind === "mode-archive") {
        nextModes = parseStoredModes(
          JSON.stringify(parsed.modes ?? []),
          importedCopy,
        );
        nextRecords = exportRecords;
      } else {
        throw new Error("无法识别的配置文件");
      }

      setStyle(nextStyle);
      setZoom(nextZoom);
      setPositionLocked(nextPositionLocked);
      setFixedMode(nextFixedMode);
      updateCopyTemplate(importedCopy);
      setModePresets(nextModes);
      setExportRecords(nextRecords);
      setModeName("");
      setRecordPreviewName(null);
      setSelectedRecordId(null);
      setSidebarTab("style");
      await persistCurrentProject({
        style: nextStyle,
        zoom: nextZoom,
        positionLocked: nextPositionLocked,
        fixedMode: nextFixedMode,
        copyTemplate: importedCopy,
        modePresets: nextModes,
        exportRecords: nextRecords,
      });
      showToast(
        `配置已导入：${nextModes.length} 个模式、${nextRecords.length} 条导出记录`,
        "success",
      );
    } catch (error) {
      showToast(
        error instanceof Error
          ? `导入失败：${error.message}`
          : "配置文件读取失败",
        "error",
      );
    }
  };

  const loadModePreset = (preset: ModePreset) => {
    setStyle({ ...DEFAULT_STYLE, ...preset.style });
    setZoom(clampZoom(preset.zoom));
    updateCopyTemplate(preset.copyTemplate || DEFAULT_COPY_TEMPLATE);
    setModeName(preset.name);
    showToast(`已读取模式「${preset.name}」及邀约文案`, "success");
  };

  const deleteModePreset = (preset: ModePreset) => {
    const next = modePresets.filter((item) => item.id !== preset.id);
    try {
      window.localStorage.setItem(
        MODE_ARCHIVE_STORAGE_KEY,
        JSON.stringify(next),
      );
      setModePresets(next);
      showToast(`已删除模式「${preset.name}」`);
    } catch {
      showToast("模式存档删除失败", "error");
    }
  };

  const copyRenderedCopy = async () => {
    if (!activeName) {
      showToast("请先在邀请名单中添加姓名", "error");
      return;
    }
    if (!renderedCopy.trim()) {
      showToast("请先填写邀约文案", "error");
      return;
    }

    try {
      await navigator.clipboard.writeText(renderedCopy);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = renderedCopy;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      if (!copied) {
        showToast("复制失败，请手动选择文案", "error");
        return;
      }
    }
    showToast(`已复制「${activeName}」的邀约文案`, "success");
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand" aria-label="启笺邀请函定制">
          <span className="brand-mark">
            <Sparkles size={17} strokeWidth={1.8} />
          </span>
          <span className="brand-copy">
            <strong>启笺</strong>
            <small>INVITATION STUDIO</small>
          </span>
        </div>

        <ol className="progress-steps" aria-label="制作步骤">
          <li className={image ? "is-done" : "is-active"}>
            <span>{image ? <Check size={12} /> : "01"}</span>上传底图
          </li>
          <li className={image ? "is-active" : ""}>
            <span>02</span>定位姓名
          </li>
          <li className={names.length ? "is-active" : ""}>
            <span>03</span>添加名单
          </li>
          <li>
            <span>04</span>导出
          </li>
        </ol>

        <div className="privacy-note">
          by 琛琪 Chenqi <strong>with DS</strong>
        </div>
      </header>

      <main className="workspace">
        <div className="section-heading">
          <div className="section-title">
            <span className="eyebrow">CANVAS</span>
            <h1>邀请函丝滑生成器</h1>
            <p className="section-subtitle">
              希望能解放你的双手！ <span>by 琛琪 Chenqi</span> 欢迎随意使用
            </p>
          </div>
          <div className="project-bar" aria-label="本地项目管理">
            <button
              type="button"
              className="project-current"
              aria-label={`打开项目库${activeProjectName ? `：${activeProjectName}` : ""}`}
              onClick={() => setProjectLibraryOpen(true)}
            >
              <span className="project-current-icon">
                <FolderOpen size={16} />
              </span>
              <span>
                <small>当前项目</small>
                <strong>{activeProjectName || "尚未创建项目"}</strong>
              </span>
            </button>
            <em className={`project-save-status is-${projectSaveStatus}`}>
              {!activeProjectId
                ? "载入图片后创建项目"
                : projectSaveStatus === "saving"
                  ? "自动保存中"
                  : projectSaveStatus === "error"
                    ? "保存失败"
                    : "已自动保存"}
            </em>
            <div className="project-bar-actions">
              <button
                type="button"
                className="project-library-button"
                onClick={() => setProjectLibraryOpen(true)}
              >
                项目库
                {projects.length > 0 && <span>{projects.length}</span>}
              </button>
              <button
                type="button"
                className="project-new-button"
                onClick={() => imageInputRef.current?.click()}
              >
                <Plus size={14} />
                新建项目
              </button>
            </div>
          </div>
        </div>

        <section className="editor-column" aria-label="邀请函预览区">
          <div
            ref={stageCardRef}
            className={`stage-card ${isDraggingImage ? "is-dragging-file" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDraggingImage(true);
            }}
            onDragLeave={(event) => {
              if (event.currentTarget === event.target) {
                setIsDraggingImage(false);
              }
            }}
            onDrop={handleImageDrop}
            onContextMenuCapture={(event) => {
              if (!image || !activeName) return;
              event.preventDefault();
              event.stopPropagation();
              void copyCurrentInvitationImage();
            }}
          >
            {!image ? (
              <EmptyStage onUpload={() => imageInputRef.current?.click()} />
            ) : (
              <>
                <div className="canvas-toolbar">
                  <div className="canvas-status">
                    <span className="status-dot" />
                    编辑预览
                  </div>
                  <div className="file-meta">
                    <span title={image.fileName}>{image.fileName}</span>
                    <i />
                    <span>
                      {image.width} × {image.height} px
                    </span>
                  </div>
                  <div className="canvas-toolbar-actions">
                    <div className="zoom-controls" aria-label="画布缩放">
                      <button
                        type="button"
                        aria-label="缩小画布"
                        disabled={zoom <= 0.5}
                        onClick={() => changeZoom(zoom - 0.1)}
                      >
                        <Minus size={13} />
                      </button>
                      <button
                        type="button"
                        className="zoom-value"
                        title="恢复 100%"
                        onClick={() => changeZoom(1)}
                      >
                        {Math.round(zoom * 100)}%
                      </button>
                      <button
                        type="button"
                        aria-label="放大画布"
                        disabled={zoom >= 2}
                        onClick={() => changeZoom(zoom + 0.1)}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                    <button
                      className="text-button"
                      type="button"
                      disabled={isCopyingImage || !activeName}
                      title="复制当前邀请函图片"
                      onClick={() => void copyCurrentInvitationImage()}
                    >
                      <Copy size={15} />
                      {isCopyingImage ? "复制中…" : "复制图片"}
                    </button>
                    <button
                      className="text-button"
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                    >
                      <ImagePlus size={15} />
                      更换底图
                    </button>
                  </div>
                </div>

                <InvitationStage
                  image={image}
                  name={activeName || "嘉宾姓名"}
                  style={style}
                  fontFamily={fontFamily}
                  fontVersion={fontVersion}
                  zoom={zoom}
                  positionLocked={positionLocked}
                  onStyleChange={updateStyle}
                />

                <div className="stage-hint">
                  <Move size={14} />
                  Shift 锁定方向 · Ctrl + 滚轮缩放 · 右键复制图片
                </div>
              </>
            )}

            {isDraggingImage && (
              <div className="drop-overlay">
                <Upload size={28} />
                <strong>松开以更换邀请函底图</strong>
              </div>
            )}
          </div>

          <div className="canvas-footer">
            <div className="footer-tip">
              <Info size={15} />
              姓名会按原图分辨率输出，不会被截图压缩。
            </div>
            {names.length > 0 && (
              <span className="recipient-counter">
                <Users size={14} /> 当前预览 {activeNameIndex + 1} / {names.length}
              </span>
            )}
          </div>
        </section>

        <aside className="control-panel" aria-label="编辑控制台">
          <div className="tabs" role="tablist" aria-label="编辑设置">
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === "style"}
              className={sidebarTab === "style" ? "is-active" : ""}
              onClick={() => setSidebarTab("style")}
            >
              姓名样式
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === "names"}
              className={sidebarTab === "names" ? "is-active" : ""}
              onClick={() => setSidebarTab("names")}
            >
              邀请名单
              {names.length > 0 && <span>{names.length}</span>}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === "records"}
              className={sidebarTab === "records" ? "is-active" : ""}
              onClick={() => setSidebarTab("records")}
            >
              导出记录
              {exportRecords.length > 0 && <span>{exportRecords.length}</span>}
            </button>
          </div>

          <div className="tab-content">
            {sidebarTab === "style" ? (
              <StylePanel
                style={style}
                onChange={updateStyle}
                customFontLoaded={customFontLoaded}
                onUploadFont={() => fontInputRef.current?.click()}
                onSmartColor={applySmartColor}
                fixedMode={fixedMode}
                onToggleFixedMode={toggleFixedMode}
                onRestoreDefault={restoreDefaultStyle}
                positionLocked={positionLocked}
                onTogglePositionLock={togglePositionLock}
                modePresets={modePresets}
                modeName={modeName}
                onModeNameChange={setModeName}
                onSaveMode={saveModePreset}
                onDownloadProjectConfig={downloadProjectConfig}
                onImportProjectConfig={() =>
                  projectConfigInputRef.current?.click()
                }
                onLoadMode={loadModePreset}
                onDeleteMode={deleteModePreset}
              />
            ) : sidebarTab === "names" ? (
              <NamesPanel
                activeName={activeName}
                activeNameIndex={activeNameIndex}
                names={names}
                namesInput={namesInput}
                quickName={quickName}
                onNamesInputChange={(value) => {
                  setNamesInput(value);
                  setRecordPreviewName(null);
                  setSelectedRecordId(null);
                }}
                onQuickNameChange={setQuickName}
                onAddQuickName={addQuickName}
                onSelectName={(index) => {
                  setActiveNameIndex(index);
                  setRecordPreviewName(null);
                  setSelectedRecordId(null);
                }}
                onRemoveName={removeName}
                onImport={() => excelInputRef.current?.click()}
                onDownloadTemplate={downloadTemplate}
              />
            ) : (
              <ExportRecordsPanel
                records={exportRecords}
                selectedRecordId={selectedRecordId}
                onSelectRecord={restoreExportRecord}
                onDownload={downloadExportRecords}
              />
            )}
          </div>

          <div className="export-panel">
            {exportProgress && (
              <div className="export-progress" role="status">
                <span />
                {exportProgress}
              </div>
            )}
            <button
              type="button"
              className="primary-button"
              disabled={!image || !names.length || isExporting}
              onClick={exportCurrent}
            >
              <Download size={17} />
              导出当前邀请函
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={!image || names.length < 2 || isExporting}
              onClick={exportAll}
            >
              <Package size={17} />
              批量导出 {names.length > 1 ? `${names.length} 份` : "全部"}
            </button>
            <p>
              PNG 高清原尺寸
              <span>·</span>
              文件名自动匹配姓名
            </p>
          </div>
        </aside>
      </main>

      <section className="copy-module" aria-labelledby="copy-module-title">
        <div className="copy-module-heading">
          <span className="copy-module-icon">
            <FileText size={17} strokeWidth={1.9} />
          </span>
          <div>
            <span className="eyebrow">MESSAGE</span>
            <h2 id="copy-module-title">邀约文案</h2>
          </div>
          <p>
            文案可直接编辑，<strong>{NAME_PLACEHOLDER}</strong> 会替换为当前姓名
          </p>
          <button
            type="button"
            className="copy-action-button"
            disabled={!activeName || !renderedCopy.trim()}
            onClick={() => void copyRenderedCopy()}
          >
            <Copy size={15} />
            一键复制
          </button>
        </div>

        <div className="copy-module-body">
          <textarea
            className="copy-input"
            aria-label="邀约文案模板"
            rows={10}
            value={copyTemplate}
            onChange={(event) => updateCopyTemplate(event.target.value)}
            placeholder="在这里编辑固定文案，并用【人名】标记姓名位置"
          />
          <div className="copy-result-line" aria-live="polite">
            <span>复制预览</span>
            <p className="copy-preview-text">
              {activeName
                ? renderedCopy
                : "添加姓名后，这里会显示替换后的文案。"}
            </p>
          </div>
        </div>

        <div className="copy-module-meta">
          <span>
            <Check size={12} />
            当前姓名：{activeName || "未添加"}
          </span>
          <span>文案自动保存在本机</span>
        </div>
      </section>

      <footer className="page-credit-footer">
        by 琛琪 Chenqi <strong>with DS</strong>
      </footer>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={handleImageInput}
      />
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        hidden
        onChange={handleExcelImport}
      />
      <input
        ref={fontInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
        hidden
        onChange={handleFontImport}
      />
      <input
        ref={projectConfigInputRef}
        type="file"
        accept=".json,application/json"
        aria-label="导入项目配置文件"
        hidden
        onChange={handleProjectConfigImport}
      />

      {projectLibraryOpen && (
        <div
          className="project-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setProjectLibraryOpen(false);
            }
          }}
        >
          <div
            className="project-library-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-library-title"
          >
            <div className="project-dialog-heading">
              <div>
                <span className="eyebrow">LOCAL PROJECTS</span>
                <h2 id="project-library-title">本地项目库</h2>
                <p>底图、文字配置、名单、文案和导出记录均保存在当前浏览器。</p>
              </div>
              <button
                type="button"
                aria-label="关闭项目库"
                onClick={() => setProjectLibraryOpen(false)}
              >
                <X size={17} />
              </button>
            </div>

            {projects.length ? (
              <div className="project-list">
                {projects.map((project) => (
                  <button
                    type="button"
                    className={`project-list-item ${
                      project.id === activeProjectId ? "is-active" : ""
                    }`}
                    key={project.id}
                    onClick={() => void openProject(project)}
                  >
                    <span className="project-list-icon">
                      <FolderOpen size={17} />
                    </span>
                    <span>
                      <strong>{project.name}</strong>
                      <small>
                        更新于 {formatExportTime(project.updatedAt)}
                      </small>
                    </span>
                    {project.id === activeProjectId ? (
                      <em>当前项目</em>
                    ) : (
                      <em>打开</em>
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <div className="project-library-empty">
                <FolderOpen size={24} strokeWidth={1.5} />
                <strong>还没有本地项目</strong>
                <p>选择一张邀请函底图，为项目命名后即可开始。</p>
              </div>
            )}

            <div className="project-dialog-footer">
              <span>项目自动保存，无需手动保存</span>
              <button
                type="button"
                onClick={() => {
                  setProjectLibraryOpen(false);
                  imageInputRef.current?.click();
                }}
              >
                <Plus size={14} />
                新建项目
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingProjectImage && (
        <div className="project-modal-backdrop">
          <form
            className="project-name-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-name-title"
            onSubmit={(event) => {
              event.preventDefault();
              void createProjectFromPending();
            }}
          >
            <div className="project-dialog-heading">
              <div>
                <span className="eyebrow">NEW PROJECT</span>
                <h2 id="project-name-title">为项目命名</h2>
                <p>确认后，底图与后续修改会立即保存到本地项目。</p>
              </div>
              <button
                type="button"
                aria-label="取消新建项目"
                onClick={() => {
                  setPendingProjectImage(null);
                  setProjectNameDraft("");
                }}
              >
                <X size={17} />
              </button>
            </div>
            <div className="project-name-preview">
              <img src={pendingProjectImage.previewUrl} alt="新项目底图预览" />
              <span>{pendingProjectImage.fileName}</span>
            </div>
            <label className="project-name-field">
              <span>项目名称</span>
              <input
                autoFocus
                aria-label="项目名称"
                value={projectNameDraft}
                onChange={(event) => setProjectNameDraft(event.target.value)}
                placeholder="例如：2026 春季发布会"
                maxLength={60}
              />
            </label>
            <div className="project-name-actions">
              <button
                type="button"
                onClick={() => {
                  setPendingProjectImage(null);
                  setProjectNameDraft("");
                }}
              >
                取消
              </button>
              <button type="submit" disabled={!projectNameDraft.trim()}>
                创建项目
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div className={`toast toast-${toast.kind}`} role="status">
          <span>
            {toast.kind === "success" ? (
              <Check size={15} />
            ) : toast.kind === "error" ? (
              <X size={15} />
            ) : (
              <Info size={15} />
            )}
          </span>
          {toast.message}
        </div>
      )}
    </div>
  );
}

function EmptyStage({ onUpload }: { onUpload: () => void }) {
  return (
    <div
      className="empty-stage"
      role="button"
      tabIndex={0}
      onClick={onUpload}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") onUpload();
      }}
    >
      <div className="empty-card-back empty-card-back-left" />
      <div className="empty-card-back empty-card-back-right" />
      <div className="empty-invitation">
        <span className="corner corner-tl" />
        <span className="corner corner-tr" />
        <span className="corner corner-bl" />
        <span className="corner corner-br" />
        <div className="sample-ornament">✦</div>
        <span className="sample-kicker">YOU ARE CORDIALLY INVITED</span>
        <strong>诚 邀</strong>
        <div className="sample-line" />
        <span className="sample-name">嘉 宾 姓 名</span>
        <div className="sample-date">MMXXVI · INVITATION</div>
        <div className="upload-orbit">
          <Upload size={22} />
        </div>
      </div>
      <div className="empty-copy">
        <span className="eyebrow">START CREATING</span>
        <h2>放入你的邀请函底图</h2>
        <p>支持 JPG、PNG、WEBP，建议使用清晰的原尺寸图片</p>
        <button
          type="button"
          className="upload-button"
          onClick={(event) => {
            event.stopPropagation();
            onUpload();
          }}
        >
          <ImagePlus size={17} />
          选择邀请函图片
        </button>
        <small>或将图片拖放到此区域 · 最大 20 MB</small>
      </div>
    </div>
  );
}

function InvitationStage({
  image,
  name,
  style,
  fontFamily,
  fontVersion,
  zoom,
  positionLocked,
  onStyleChange,
}: {
  image: InvitationImage;
  name: string;
  style: NameStyle;
  fontFamily: string;
  fontVersion: number;
  zoom: number;
  positionLocked: boolean;
  onStyleChange: <K extends keyof NameStyle>(
    key: K,
    value: NameStyle[K],
  ) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [dragAxis, setDragAxis] = useState<"horizontal" | "vertical" | null>(
    null,
  );
  const dragState = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    styleX: number;
    styleY: number;
  } | null>(null);

  const displayFontSize = useMemo(() => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) return style.size;

    const autoFitScale = style.autoFit ? getAutoFitLengthScale(name) : 1;
    const baseSize = style.size * autoFitScale;
    const fontPx = (image.width * baseSize) / 100;
    const spacing = (fontPx * style.letterSpacing) / 100;
    context.font = `700 ${fontPx}px ${fontFamily}`;
    const textWidth = measureSpacedText(context, name, spacing);
    const maxWidth = image.width * 0.82;
    return style.autoFit && textWidth > maxWidth
      ? (baseSize * maxWidth) / textWidth
      : baseSize;
  }, [fontFamily, fontVersion, image.width, name, style]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (!stage || positionLocked) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      styleX: style.x,
      styleY: style.y,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    const drag = dragState.current;
    if (!stage || !drag || drag.pointerId !== event.pointerId || positionLocked) {
      return;
    }
    const rect = stage.getBoundingClientRect();
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    const lockHorizontal = event.shiftKey && Math.abs(deltaX) >= Math.abs(deltaY);
    const lockVertical = event.shiftKey && !lockHorizontal;
    setDragAxis(
      event.shiftKey ? (lockHorizontal ? "horizontal" : "vertical") : null,
    );
    let nextX = Math.min(
      96,
      Math.max(4, drag.styleX + (deltaX / rect.width) * 100),
    );
    let nextY = Math.min(
      96,
      Math.max(4, drag.styleY + (deltaY / rect.height) * 100),
    );
    if (lockHorizontal) nextY = drag.styleY;
    if (lockVertical) nextX = drag.styleX;
    onStyleChange("x", Number(nextX.toFixed(2)));
    onStyleChange("y", Number(nextY.toFixed(2)));
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragState.current?.pointerId === event.pointerId) {
      dragState.current = null;
      setDragAxis(null);
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (positionLocked) {
      if (event.key.startsWith("Arrow")) event.preventDefault();
      return;
    }
    const amount = event.shiftKey ? 1 : 0.2;
    const keyMap: Record<string, [number, number]> = {
      ArrowLeft: [-amount, 0],
      ArrowRight: [amount, 0],
      ArrowUp: [0, -amount],
      ArrowDown: [0, amount],
    };
    const change = keyMap[event.key];
    if (!change) return;
    event.preventDefault();
    onStyleChange(
      "x",
      Number(Math.min(96, Math.max(4, style.x + change[0])).toFixed(2)),
    );
    onStyleChange(
      "y",
      Number(Math.min(96, Math.max(4, style.y + change[1])).toFixed(2)),
    );
  };

  return (
    <div className={`invitation-viewport ${zoom > 1 ? "is-zoomed" : ""}`}>
      <div
        ref={stageRef}
        className={`invitation-stage ${
          dragAxis ? `is-locking-${dragAxis}` : ""
        }`}
        style={
          {
            aspectRatio: `${image.width} / ${image.height}`,
            "--image-ratio": image.width / image.height,
            "--canvas-zoom": zoom,
          } as CSSProperties
        }
      >
        <img src={image.url} alt="邀请函底图" draggable={false} />
        <div className="editor-baseline editor-baseline-x" style={{ top: `${style.y}%` }} />
        <div className="editor-baseline editor-baseline-y" style={{ left: `${style.x}%` }} />
        <div
          className={`name-overlay ${
            positionLocked ? "is-position-locked" : ""
          }`}
          role="button"
          tabIndex={0}
          aria-label={
            positionLocked
              ? `姓名位置已锁定，水平 ${style.x}%，垂直 ${style.y}%。`
              : `姓名位置，水平 ${style.x}%，垂直 ${style.y}%。拖动或使用方向键调整位置。`
          }
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          style={{
            left: `${style.x}%`,
            top: `${style.y}%`,
            color: style.color,
            fontSize: `${displayFontSize}cqw`,
            letterSpacing: `${style.letterSpacing / 100}em`,
            textShadow: buildNameTextShadow(style),
            fontFamily,
          }}
        >
          <span>{name}</span>
          <i className="drag-handle" aria-hidden="true">
            {positionLocked ? <Lock size={11} /> : <Move size={11} />}
          </i>
        </div>
      </div>
    </div>
  );
}

function StylePanel({
  style,
  onChange,
  customFontLoaded,
  onUploadFont,
  onSmartColor,
  fixedMode,
  onToggleFixedMode,
  onRestoreDefault,
  positionLocked,
  onTogglePositionLock,
  modePresets,
  modeName,
  onModeNameChange,
  onSaveMode,
  onDownloadProjectConfig,
  onImportProjectConfig,
  onLoadMode,
  onDeleteMode,
}: {
  style: NameStyle;
  onChange: <K extends keyof NameStyle>(key: K, value: NameStyle[K]) => void;
  customFontLoaded: boolean;
  onUploadFont: () => void;
  onSmartColor: () => void;
  fixedMode: boolean;
  onToggleFixedMode: () => void;
  onRestoreDefault: () => void;
  positionLocked: boolean;
  onTogglePositionLock: () => void;
  modePresets: ModePreset[];
  modeName: string;
  onModeNameChange: (value: string) => void;
  onSaveMode: () => void;
  onDownloadProjectConfig: () => void;
  onImportProjectConfig: () => void;
  onLoadMode: (preset: ModePreset) => void;
  onDeleteMode: (preset: ModePreset) => void;
}) {
  return (
    <div className="style-panel">
      <section className="control-section">
        <div className="control-heading">
          <span>字体</span>
          <small>{customFontLoaded ? "自定义字体已启用" : "默认字体"}</small>
        </div>
        <div className="font-card">
          <div className="font-preview">
            <span>方正兰亭</span>
            <strong>粗黑简体</strong>
          </div>
          <div className="font-details">
            <strong>{customFontLoaded ? "已载入字体文件" : "FZLanTingHeiS"}</strong>
            <small>
              {customFontLoaded
                ? fixedMode
                  ? "已随固定模式保存在本机"
                  : "本次编辑中生效"
                : "未安装时会自动使用同类粗黑体"}
            </small>
          </div>
          <button type="button" className="mini-button" onClick={onUploadFont}>
            上传字体
          </button>
        </div>
      </section>

      <section className="control-section">
        <div className={`fixed-mode-card ${fixedMode ? "is-fixed" : ""}`}>
          <span className="fixed-mode-icon">
            <Lock size={15} />
          </span>
          <div>
            <strong>{fixedMode ? "固定模式已开启" : "保存并固定模式"}</strong>
            <small>
              {fixedMode
                ? "之后的修改会自动保存"
                : "下次打开自动恢复当前配置"}
            </small>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="固定当前样式"
            aria-checked={fixedMode}
            className={`switch ${fixedMode ? "is-on" : ""}`}
            onClick={onToggleFixedMode}
          >
            <span />
          </button>
        </div>
        {fixedMode && (
          <div className="fixed-mode-footer">
            <span>
              <Check size={11} />
              位置、字号、颜色与发光已保存在本机
            </span>
            <button type="button" onClick={onRestoreDefault}>
              恢复默认
            </button>
          </div>
        )}
      </section>

      <section className="control-section">
        <div className="control-heading">
          <span>模式存档</span>
          <small>
            {modePresets.length
              ? `已保存 ${modePresets.length} 个模式`
              : "保存多套常用样式"}
          </small>
        </div>
        <div className="mode-archive-card">
          <span className="mode-archive-icon">
            <Archive size={16} />
          </span>
          <input
            aria-label="模式名称"
            value={modeName}
            onChange={(event) => onModeNameChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onSaveMode();
            }}
            placeholder="输入模式名称"
            maxLength={30}
          />
          <button type="button" onClick={onSaveMode}>
            <Save size={13} />
            保存当前
          </button>
        </div>
        {modePresets.length > 0 ? (
          <div className="mode-preset-list" aria-label="已保存的模式">
            {modePresets.map((preset) => (
              <div className="mode-preset" key={preset.id}>
                <button
                  type="button"
                  className="mode-preset-load"
                  aria-label={`读取模式 ${preset.name}`}
                  onClick={() => onLoadMode(preset)}
                >
                  <FolderOpen size={14} />
                  <span>
                    <strong>{preset.name}</strong>
                    <small>
                      字号 {preset.style.size}% · 缩放{" "}
                      {Math.round(preset.zoom * 100)}% · 含文案
                    </small>
                  </span>
                </button>
                <button
                  type="button"
                  className="mode-preset-delete"
                  aria-label={`删除模式 ${preset.name}`}
                  title="删除此模式"
                  onClick={() => onDeleteMode(preset)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="mode-archive-empty">
            为当前位置、字号、颜色和画布缩放命名后保存，之后可随时读取。
          </p>
        )}
        <div className="mode-archive-export">
          <span>项目配置会覆盖当前样式、文案、模式和记录，底图与名单保留</span>
          <div className="mode-archive-export-actions">
            <button
              type="button"
              aria-label="导入项目配置"
              onClick={onImportProjectConfig}
            >
              <FolderOpen size={13} />
              导入配置
            </button>
            <button
              type="button"
              aria-label="保存项目到本地"
              onClick={onDownloadProjectConfig}
            >
              <ArrowDownToLine size={13} />
              保存项目
            </button>
          </div>
        </div>
      </section>

      <section className="control-section">
        <div className="control-heading">
          <span>位置</span>
          <div className="position-heading-actions">
            <button
              type="button"
              role="switch"
              aria-checked={positionLocked}
              aria-label={positionLocked ? "解锁姓名位置" : "锁定姓名位置"}
              className={`position-lock-button ${
                positionLocked ? "is-locked" : ""
              }`}
              onClick={onTogglePositionLock}
            >
              <Lock size={13} />
              {positionLocked ? "已锁定" : "锁定"}
            </button>
            <button
              type="button"
              className="icon-text-button"
              disabled={positionLocked}
              onClick={() => {
                onChange("x", DEFAULT_STYLE.x);
                onChange("y", DEFAULT_STYLE.y);
              }}
            >
              <RotateCcw size={13} />
              复位
            </button>
          </div>
        </div>
        <div className="position-grid">
          <label>
            <span>水平 X</span>
            <div>
              <input
                type="number"
                min="4"
                max="96"
                value={style.x}
                disabled={positionLocked}
                onChange={(event) =>
                  onChange(
                    "x",
                    Math.min(96, Math.max(4, Number(event.target.value))),
                  )
                }
              />
              <em>%</em>
            </div>
          </label>
          <label>
            <span>垂直 Y</span>
            <div>
              <input
                type="number"
                min="4"
                max="96"
                value={style.y}
                disabled={positionLocked}
                onChange={(event) =>
                  onChange(
                    "y",
                    Math.min(96, Math.max(4, Number(event.target.value))),
                  )
                }
              />
              <em>%</em>
            </div>
          </label>
        </div>
        <div className="position-presets">
          <button
            type="button"
            disabled={positionLocked}
            onClick={() => onChange("x", 50)}
          >
            水平居中
          </button>
          <button
            type="button"
            disabled={positionLocked}
            onClick={() => onChange("y", 50)}
          >
            垂直居中
          </button>
          <button
            type="button"
            disabled={positionLocked}
            onClick={() => onChange("y", 63)}
          >
            下三分之一
          </button>
          <button
            type="button"
            disabled={positionLocked}
            onClick={() => onChange("y", 82)}
          >
            靠下
          </button>
        </div>
      </section>

      <section className="control-section">
        <div className="control-heading">
          <span>文字尺寸</span>
          <strong>{style.size.toFixed(1)}%</strong>
        </div>
        <label className="range-row">
          <span className="range-min">小</span>
          <input
            type="range"
            min="2"
            max="14"
            step="0.1"
            value={style.size}
            onChange={(event) => onChange("size", Number(event.target.value))}
          />
          <span className="range-max">大</span>
        </label>
        <label className="auto-fit-option">
          <input
            type="checkbox"
            checked={style.autoFit}
            onChange={(event) => onChange("autoFit", event.target.checked)}
          />
          <span>
            <strong>自动适配字数</strong>
            <small>
              {style.autoFit
                ? "当前字号作为上限，姓名过长时自动缩小"
                : "固定使用当前字号，不随字数缩小"}
            </small>
          </span>
        </label>
      </section>

      <section className="control-section">
        <div className="control-heading">
          <span>字距</span>
          <strong>{style.letterSpacing}</strong>
        </div>
        <input
          className="wide-range"
          type="range"
          min="0"
          max="24"
          step="1"
          value={style.letterSpacing}
          onChange={(event) =>
            onChange("letterSpacing", Number(event.target.value))
          }
        />
      </section>

      <section className="control-section">
        <div className="control-heading">
          <span>姓名颜色</span>
          <strong className="color-value">{style.color.toUpperCase()}</strong>
        </div>
        <div className="color-row">
          {COLOR_SWATCHES.map((color) => (
            <button
              key={color}
              type="button"
              className={`color-swatch ${style.color === color ? "is-active" : ""}`}
              style={{ backgroundColor: color }}
              aria-label={`选择颜色 ${color}`}
              onClick={() => onChange("color", color)}
            >
              {style.color === color && <Check size={13} />}
            </button>
          ))}
          <label className="custom-color" title="选择自定义颜色">
            <Plus size={15} />
            <input
              type="color"
              value={style.color}
              onChange={(event) => onChange("color", event.target.value)}
            />
          </label>
          <button
            type="button"
            className="smart-color"
            onClick={onSmartColor}
            title="根据当前位置的底色自动适配姓名颜色"
          >
            <Sparkles size={12} />
            智能配色
          </button>
        </div>
      </section>

      <section className="control-section glow-section">
        <div className="compact-section">
          <div>
            <span className="setting-title">姓名发光</span>
            <small>增加光晕，让姓名更醒目</small>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="姓名发光"
            aria-checked={style.glow}
            className={`switch ${style.glow ? "is-on" : ""}`}
            onClick={() => onChange("glow", !style.glow)}
          >
            <span />
          </button>
        </div>
        {style.glow && (
          <div className="glow-expanded">
            <label className="glow-range-row">
              <span>光晕强度</span>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={style.glowStrength}
                onChange={(event) =>
                  onChange("glowStrength", Number(event.target.value))
                }
              />
              <strong>{style.glowStrength}</strong>
            </label>
            <div className="glow-color-row">
              <span>光晕颜色</span>
              <div>
                {GLOW_SWATCHES.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`光晕颜色 ${color}`}
                    className={`glow-swatch ${
                      style.glowColor === color ? "is-active" : ""
                    }`}
                    style={{ backgroundColor: color }}
                    onClick={() => onChange("glowColor", color)}
                  >
                    {style.glowColor === color && <Check size={10} />}
                  </button>
                ))}
                <label
                  className="glow-custom-color"
                  title="自定义光晕颜色"
                >
                  <Plus size={12} />
                  <input
                    type="color"
                    aria-label="自定义光晕颜色"
                    value={style.glowColor}
                    onChange={(event) =>
                      onChange("glowColor", event.target.value)
                    }
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="control-section compact-section">
        <div>
          <span className="setting-title">柔和文字阴影</span>
          <small>提升浅色背景上的可读性</small>
        </div>
        <button
          type="button"
          role="switch"
          aria-label="柔和文字阴影"
          aria-checked={style.shadow}
          className={`switch ${style.shadow ? "is-on" : ""}`}
          onClick={() => onChange("shadow", !style.shadow)}
        >
          <span />
        </button>
      </section>
    </div>
  );
}

function ExportRecordsPanel({
  records,
  selectedRecordId,
  onSelectRecord,
  onDownload,
}: {
  records: ExportRecord[];
  selectedRecordId: string | null;
  onSelectRecord: (record: ExportRecord) => void;
  onDownload: () => void;
}) {
  return (
    <div className="records-panel">
      <div className="records-overview">
        <span className="records-icon">
          <FileSpreadsheet size={20} strokeWidth={1.8} />
        </span>
        <div>
          <strong>导出记录</strong>
          <small>每次导出当前邀请函，自动登记一个人名</small>
        </div>
        <button type="button" disabled={!records.length} onClick={onDownload}>
          <Download size={14} />
          下载表格
        </button>
      </div>

      {records.length ? (
        <>
          <div className="records-list-heading" aria-hidden="true">
            <span>ID</span>
            <span>姓名</span>
            <span>导出时间</span>
          </div>
          <div className="records-list" aria-label="导出记录列表">
            {records.map((record) => (
              <button
                type="button"
                className={`record-row ${
                  selectedRecordId === record.id ? "is-active" : ""
                }`}
                key={`${record.id}-${record.exportedAt}`}
                aria-label={`恢复记录 ${record.id} ${record.name}`}
                onClick={() => onSelectRecord(record)}
              >
                <span className="record-id">#{record.id}</span>
                <strong title={record.name}>{record.name}</strong>
                <time dateTime={record.exportedAt}>
                  {formatExportTime(record.exportedAt)}
                </time>
              </button>
            ))}
          </div>
          <div className="records-summary">
            已登记 <strong>{records.length}</strong> 条记录
          </div>
        </>
      ) : (
        <div className="records-empty">
          <span>
            <FileSpreadsheet size={22} strokeWidth={1.5} />
          </span>
          <strong>还没有导出记录</strong>
          <p>导出当前邀请函后，姓名与唯一 ID 会自动出现在这里。</p>
        </div>
      )}
    </div>
  );
}

function NamesPanel({
  activeName,
  activeNameIndex,
  names,
  namesInput,
  quickName,
  onNamesInputChange,
  onQuickNameChange,
  onAddQuickName,
  onSelectName,
  onRemoveName,
  onImport,
  onDownloadTemplate,
}: {
  activeName: string;
  activeNameIndex: number;
  names: string[];
  namesInput: string;
  quickName: string;
  onNamesInputChange: (value: string) => void;
  onQuickNameChange: (value: string) => void;
  onAddQuickName: () => void;
  onSelectName: (index: number) => void;
  onRemoveName: (index: number) => void;
  onImport: () => void;
  onDownloadTemplate: () => void;
}) {
  return (
    <div className="names-panel">
      <div className="import-card">
        <span className="import-icon">
          <FileSpreadsheet size={22} />
        </span>
        <div>
          <strong>从 Excel 批量导入</strong>
          <small>自动读取表格中包含姓名的列</small>
        </div>
        <button type="button" onClick={onImport}>
          选择文件
        </button>
        <button
          type="button"
          className="template-link"
          onClick={onDownloadTemplate}
        >
          下载名单模板
          <ArrowDownToLine size={12} />
        </button>
      </div>

      <section className="control-section names-entry">
        <div className="control-heading">
          <span>直接输入</span>
          <small>每行一个姓名</small>
        </div>
        <div className="quick-add">
          <input
            type="text"
            placeholder="输入姓名，按回车添加"
            value={quickName}
            onChange={(event) => onQuickNameChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onAddQuickName();
            }}
          />
          <button type="button" onClick={onAddQuickName} aria-label="添加姓名">
            <Plus size={17} />
          </button>
        </div>
        <textarea
          value={namesInput}
          onChange={(event) => onNamesInputChange(event.target.value)}
          placeholder={"张三\n李四\n王五"}
          spellCheck={false}
        />
        <div className="entry-summary">
          <span>
            已识别 <strong>{names.length}</strong> 个姓名
          </span>
          {names.length > 0 && (
            <button type="button" onClick={() => onNamesInputChange("")}>
              清空
            </button>
          )}
        </div>
      </section>

      {names.length > 0 && (
        <section className="control-section recipient-section">
          <div className="control-heading">
            <span>预览名单</span>
            <small>点击切换画布姓名</small>
          </div>
          <div className="recipient-list">
            {names.map((name, index) => (
              <button
                key={`${name}-${index}`}
                type="button"
                className={`recipient-chip ${
                  activeNameIndex === index ? "is-active" : ""
                }`}
                onClick={() => onSelectName(index)}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                {name}
                <i
                  role="button"
                  tabIndex={0}
                  aria-label={`删除 ${name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onRemoveName(index);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.stopPropagation();
                      onRemoveName(index);
                    }
                  }}
                >
                  <X size={11} />
                </i>
              </button>
            ))}
          </div>
          <div className="active-name-note">
            <AlignCenter size={14} />
            画布当前预览：<strong>{activeName}</strong>
          </div>
        </section>
      )}
    </div>
  );
}

export default App;
