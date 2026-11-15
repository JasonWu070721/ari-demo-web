"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
} from "@tiptap/react";
import {
  Extension,
  Node,
  mergeAttributes,
  type Attributes,
} from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TextStyleKit } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import Image from "@tiptap/extension-image";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TableKit } from "@tiptap/extension-table";
import Placeholder from "@tiptap/extension-placeholder";
import {
  maskTemplateImages,
  restoreTemplateImages,
  placeholderImage,
} from "@/lib/template-renderer";
import { templateFonts, safeTemplateUrl } from "@/lib/templates";
import { useI18n } from "./i18n-provider";

const TemplateImage = Image.extend({
  addAttributes() {
    const attributes: Attributes = this.parent?.() || {};
    return {
      ...attributes,
      src: {
        ...attributes.src,
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.getAttribute("data-template-src") ||
          element.getAttribute("src"),
      },
    };
  },
  renderHTML({ HTMLAttributes }) {
    const attributes = { ...HTMLAttributes };
    if (String(attributes.src || "").includes("${")) {
      attributes["data-template-src"] = attributes.src;
      attributes.src = placeholderImage;
    }
    return ["img", mergeAttributes(this.options.HTMLAttributes, attributes)];
  },
  addNodeView() {
    return ({ node }) => {
      const image = document.createElement("img");
      const update = (current: ProseMirrorNode) => {
        if (current.type.name !== "image") return false;
        const src = String(current.attrs.src || "");
        const placeholder = src.includes("${");
        image.src = placeholder ? placeholderImage : src;
        image.alt = current.attrs.alt || "";
        image.style.cssText = current.attrs.style || "";
        image.className = placeholder ? "template-image-placeholder" : "";
        for (const attribute of ["width", "height"]) {
          if (current.attrs[attribute])
            image.setAttribute(attribute, current.attrs[attribute]);
          else image.removeAttribute(attribute);
        }
        return true;
      };
      update(node);
      return { dom: image, update };
    };
  },
});

const TemplateContainer = Node.create({
  name: "templateContainer",
  group: "block",
  content: "block*",
  addAttributes() {
    return {
      tag: {
        default: "div",
        parseHTML: (element) => element.tagName.toLowerCase(),
        rendered: false,
      },
    };
  },
  parseHTML() {
    return ["div", "section", "header", "footer", "article"].map((tag) => ({
      tag,
    }));
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      ["div", "section", "header", "footer", "article"].includes(node.attrs.tag)
        ? node.attrs.tag
        : "div",
      mergeAttributes(HTMLAttributes),
      0,
    ];
  },
});

const TemplateAttributes = Extension.create({
  name: "templateAttributes",
  addGlobalAttributes() {
    return [
      {
        types: [
          "paragraph",
          "heading",
          "table",
          "tableRow",
          "tableCell",
          "tableHeader",
          "templateContainer",
          "image",
          "bulletList",
          "orderedList",
          "listItem",
          "blockquote",
        ],
        attributes: Object.fromEntries(
          ["class", "style", "data-print-option"].map((attribute) => [
            attribute,
            {
              default: null,
              parseHTML: (element: HTMLElement) =>
                element.getAttribute(attribute),
              renderHTML: (attrs: Record<string, string>) =>
                attrs[attribute] ? { [attribute]: attrs[attribute] } : {},
            },
          ]),
        ),
      },
    ];
  },
});

export function readImage(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    return Promise.reject(new Error("Choose a PNG, JPEG or WebP image."));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.readAsDataURL(file);
  });
}

export function RichTextEditor({
  value,
  onChange,
  onReady,
  compact = false,
  defaultFont = "Arial",
}: {
  value: string;
  onChange: (html: string) => void;
  onReady?: (editor: Editor | null) => void;
  compact?: boolean;
  defaultFont?: string;
}) {
  const { t } = useI18n();
  const lastValue = useRef(value);
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  }, [onChange]);
  const [action, setAction] = useState<"link" | "table" | null>(null);
  const [url, setUrl] = useState("");
  const [rows, setRows] = useState(3);
  const [columns, setColumns] = useState(4);
  const [error, setError] = useState("");
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false } }),
      TextStyleKit,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      TemplateImage.configure({ allowBase64: true }),
      TableKit.configure({ table: { resizable: true } }),
      Placeholder.configure({ placeholder: t("Start writing your template…") }),
      TemplateContainer,
      TemplateAttributes,
    ],
    content: maskTemplateImages(value),
    editorProps: {
      attributes: {
        class: "rich-text-content",
        "aria-label": t("Template content"),
        role: "textbox",
        "aria-multiline": "true",
      },
    },
    onUpdate: ({ editor: current }) => {
      const html = restoreTemplateImages(current.getHTML());
      lastValue.current = html;
      change.current(html);
    },
  });
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current?.isActive("bold"),
      italic: current?.isActive("italic"),
      underline: current?.isActive("underline"),
      strike: current?.isActive("strike"),
      bullet: current?.isActive("bulletList"),
      ordered: current?.isActive("orderedList"),
      table: current?.isActive("table"),
      canUndo: current?.can().undo(),
      canRedo: current?.can().redo(),
      heading: current?.getAttributes("heading").level || 0,
      align: current?.getAttributes("paragraph").textAlign || "left",
      font: current?.getAttributes("textStyle").fontFamily || "",
      size: current?.getAttributes("textStyle").fontSize || "14px",
    }),
  });
  useEffect(() => {
    if (editor && value !== lastValue.current) {
      editor.commands.setContent(maskTemplateImages(value), {
        emitUpdate: false,
      });
      lastValue.current = value;
    }
  }, [editor, value]);
  useEffect(() => {
    onReady?.(editor);
    return () => onReady?.(null);
  }, [editor, onReady]);
  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (
      !["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key) ||
      (event.target as HTMLElement).tagName !== "BUTTON"
    )
      return;
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(
        "button:not(:disabled)",
      ),
    );
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? buttons.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) %
            buttons.length;
    buttons[next]?.focus();
  }
  if (!editor)
    return <div className="rich-text-loading">{t("Loading editor…")}</div>;
  function tool(
    label: string,
    content: React.ReactNode,
    run: () => void,
    pressed?: boolean,
    disabled = false,
  ) {
    return (
      <button
        type="button"
        className="editor-tool"
        title={t(label)}
        aria-label={t(label)}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={run}
      >
        {content}
      </button>
    );
  }
  return (
    <div className={`rich-text-editor ${compact ? "compact" : ""}`}>
      <div
        className="rich-text-toolbar"
        role="toolbar"
        aria-label={t("Formatting toolbar")}
        onKeyDown={keyboard}
      >
        <select
          aria-label={t("Format")}
          value={state?.heading || 0}
          onChange={(event) => {
            const level = Number(event.target.value);
            if (level)
              editor
                .chain()
                .focus()
                .toggleHeading({ level: level as 1 | 2 | 3 })
                .run();
            else editor.chain().focus().setParagraph().run();
          }}
        >
          <option value={0}>{t("Paragraph")}</option>
          {[1, 2, 3].map((level) => (
            <option value={level} key={level}>
              {t("Heading")} {level}
            </option>
          ))}
        </select>
        <select
          aria-label={t("Font")}
          value={state?.font || defaultFont}
          onChange={(event) =>
            editor.chain().focus().setFontFamily(event.target.value).run()
          }
        >
          {templateFonts.map((font) => (
            <option key={font}>{font}</option>
          ))}
        </select>
        <select
          aria-label={t("Font size")}
          value={state?.size}
          onChange={(event) =>
            editor.chain().focus().setFontSize(event.target.value).run()
          }
        >
          {[10, 12, 14, 16, 18, 20, 24, 28, 36, 48].map((size) => (
            <option key={size} value={`${size}px`}>
              {size}
            </option>
          ))}
        </select>
        {tool(
          "Bold",
          <b>B</b>,
          () => editor.chain().focus().toggleBold().run(),
          state?.bold,
        )}
        {tool(
          "Italic",
          <i>I</i>,
          () => editor.chain().focus().toggleItalic().run(),
          state?.italic,
        )}
        {tool(
          "Underline",
          <u>U</u>,
          () => editor.chain().focus().toggleUnderline().run(),
          state?.underline,
        )}
        {tool(
          "Strikethrough",
          <s>S</s>,
          () => editor.chain().focus().toggleStrike().run(),
          state?.strike,
        )}
        <label className="editor-color" title={t("Text color")}>
          <span aria-hidden="true">A</span>
          <input
            aria-label={t("Text color")}
            type="color"
            defaultValue="#26372c"
            onChange={(event) =>
              editor.chain().focus().setColor(event.target.value).run()
            }
          />
        </label>
        <label
          className="editor-color background-color"
          title={t("Highlight color")}
        >
          <span aria-hidden="true">A</span>
          <input
            aria-label={t("Highlight color")}
            type="color"
            defaultValue="#fff2b5"
            onChange={(event) =>
              editor
                .chain()
                .focus()
                .setBackgroundColor(event.target.value)
                .run()
            }
          />
        </label>
        <select
          aria-label={t("Text alignment")}
          value={state?.align}
          onChange={(event) =>
            editor.chain().focus().setTextAlign(event.target.value).run()
          }
        >
          {["left", "center", "right", "justify"].map((align) => (
            <option key={align} value={align}>
              {t(align)}
            </option>
          ))}
        </select>
        {tool(
          "Bullet list",
          "• ≡",
          () => editor.chain().focus().toggleBulletList().run(),
          state?.bullet,
        )}
        {tool(
          "Numbered list",
          "1. ≡",
          () => editor.chain().focus().toggleOrderedList().run(),
          state?.ordered,
        )}
        {tool("Block quote", "❝", () =>
          editor.chain().focus().toggleBlockquote().run(),
        )}
        {tool("Insert link", "↗", () => {
          setUrl(editor.getAttributes("link").href || "https://");
          setAction("link");
        })}
        {tool("Remove link", "↙", () =>
          editor.chain().focus().unsetLink().run(),
        )}
        {tool("Insert table", "▦", () => setAction("table"))}
        <label className="editor-tool image-tool" title={t("Insert image")}>
          <span aria-hidden="true">▧</span>
          <input
            aria-label={t("Insert image")}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              try {
                editor
                  .chain()
                  .focus()
                  .setImage({ src: await readImage(file), alt: file.name })
                  .run();
                setError("");
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Could not read the file.",
                );
              }
              event.target.value = "";
            }}
          />
        </label>
        {tool("Horizontal line", "―", () =>
          editor.chain().focus().setHorizontalRule().run(),
        )}
        {tool("Clear formatting", "Tx", () =>
          editor.chain().focus().unsetAllMarks().clearNodes().run(),
        )}
        {tool(
          "Undo",
          "↶",
          () => editor.chain().focus().undo().run(),
          undefined,
          !state?.canUndo,
        )}
        {tool(
          "Redo",
          "↷",
          () => editor.chain().focus().redo().run(),
          undefined,
          !state?.canRedo,
        )}
      </div>
      {state?.table && (
        <div
          className="table-tools"
          role="toolbar"
          aria-label={t("Table tools")}
        >
          {[
            ["Add row", () => editor.chain().focus().addRowAfter().run()],
            ["Delete row", () => editor.chain().focus().deleteRow().run()],
            ["Add column", () => editor.chain().focus().addColumnAfter().run()],
            [
              "Delete column",
              () => editor.chain().focus().deleteColumn().run(),
            ],
            ["Merge cells", () => editor.chain().focus().mergeCells().run()],
            ["Split cell", () => editor.chain().focus().splitCell().run()],
            [
              "Toggle header",
              () => editor.chain().focus().toggleHeaderRow().run(),
            ],
            ["Delete table", () => editor.chain().focus().deleteTable().run()],
          ].map(([label, run]) => (
            <button
              className="button small"
              type="button"
              key={String(label)}
              onClick={run as () => void}
            >
              {t(String(label))}
            </button>
          ))}
          <select
            aria-label={t("Repeat selected row")}
            value={editor.getAttributes("tableRow").class || ""}
            onChange={(event) =>
              editor
                .chain()
                .focus()
                .updateAttributes("tableRow", {
                  class: event.target.value || null,
                })
                .run()
            }
          >
            <option value="">{t("Single row")}</option>
            {[
              "partsClass",
              "laborClass",
              "diagClass",
              "statementClass",
              "historyClass",
            ].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </div>
      )}
      {action && (
        <div className="editor-inline-form">
          {action === "link" ? (
            <label>
              {t("Link URL")}
              <input
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </label>
          ) : (
            <>
              <label>
                {t("Rows")}
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={rows}
                  onChange={(event) => setRows(Number(event.target.value))}
                />
              </label>
              <label>
                {t("Columns")}
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={columns}
                  onChange={(event) => setColumns(Number(event.target.value))}
                />
              </label>
            </>
          )}
          <button
            type="button"
            className="button primary small"
            onClick={() => {
              if (action === "link") {
                const href = safeTemplateUrl(url);
                if (!href) {
                  setError("Enter a valid link.");
                  return;
                }
                editor
                  .chain()
                  .focus()
                  .extendMarkRange("link")
                  .setLink({ href })
                  .run();
              } else
                editor
                  .chain()
                  .focus()
                  .insertTable({
                    rows: Math.max(1, Math.min(30, rows || 1)),
                    cols: Math.max(1, Math.min(12, columns || 1)),
                    withHeaderRow: true,
                  })
                  .run();
              setAction(null);
              setError("");
            }}
          >
            {t("Insert")}
          </button>
          <button
            type="button"
            className="button small"
            onClick={() => setAction(null)}
          >
            {t("Cancel")}
          </button>
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      <EditorContent editor={editor} style={{ fontFamily: defaultFont }} />
    </div>
  );
}
