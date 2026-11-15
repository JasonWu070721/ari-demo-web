"use client";

/* eslint-disable @next/next/no-img-element -- Editor previews display browser-local image data URLs. */

import { useState, type DragEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Plus,
  Trash2,
} from "lucide-react";
import {
  createEmailBlock,
  duplicateEmailBlock,
  emailBlockTypes,
  findEmailBlock,
  insertEmailBlock,
  removeEmailBlock,
  updateEmailBlock,
  templateFonts,
  type EmailBlock,
  type EmailBlockType,
  type EmailDesign,
} from "@/lib/templates";
import { sanitizeTemplateHtml } from "@/lib/template-renderer";
import { useI18n } from "./i18n-provider";
import { Field } from "./ui";
import { RichTextEditor, readImage } from "./rich-text-editor";

function position(
  blocks: EmailBlock[],
  id: string,
  parentId: string | null = null,
  column = 0,
):
  | { parentId: string | null; column: number; index: number; count: number }
  | undefined {
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    if (block.id === id)
      return { parentId, column, index, count: blocks.length };
    for (let current = 0; current < block.columns.length; current++) {
      const found = position(block.columns[current], id, block.id, current);
      if (found) return found;
    }
  }
}

export function EmailTemplateBuilder({
  design,
  onChange,
}: {
  design: EmailDesign;
  onChange: (design: EmailDesign) => void;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState("Content");
  const [selected, setSelected] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState("");
  const block = findEmailBlock(design.blocks, selected);
  function changeBlock(fields: Partial<EmailBlock>) {
    if (block)
      onChange({
        ...design,
        blocks: updateEmailBlock(design.blocks, block.id, (current) => ({
          ...current,
          ...fields,
        })),
      });
  }
  function insert(
    type: EmailBlockType,
    parentId: string | null = null,
    column = 0,
  ) {
    const next = createEmailBlock(type);
    const current = position(design.blocks, selected);
    const destination = parentId
      ? { parentId, column, index: 10000 }
      : current
        ? { ...current, index: current.index + 1 }
        : { parentId: null, column: 0, index: design.blocks.length };
    onChange({
      ...design,
      blocks: insertEmailBlock(
        design.blocks,
        next,
        destination.parentId,
        destination.column,
        destination.index,
      ),
    });
    setSelected(next.id);
    setAnnouncement(t("Block added."));
  }
  function move(
    id: string,
    parentId: string | null,
    column: number,
    index: number,
  ) {
    const moving = findEmailBlock(design.blocks, id);
    const source = position(design.blocks, id);
    if (
      !moving ||
      !source ||
      moving.id === parentId ||
      (parentId && findEmailBlock(moving.columns.flat(), parentId))
    )
      return;
    const adjusted =
      source.parentId === parentId &&
      source.column === column &&
      source.index < index
        ? index - 1
        : index;
    onChange({
      ...design,
      blocks: insertEmailBlock(
        removeEmailBlock(design.blocks, id),
        moving,
        parentId,
        column,
        adjusted,
      ),
    });
    setAnnouncement(t("Block moved."));
  }
  function drop(
    event: DragEvent,
    parentId: string | null,
    column: number,
    index: number,
  ) {
    event.preventDefault();
    event.stopPropagation();
    move(event.dataTransfer.getData("text/plain"), parentId, column, index);
  }
  function blockView(
    row: EmailBlock,
    index: number,
    siblings: EmailBlock[],
    parentId: string | null = null,
    column = 0,
  ): React.ReactNode {
    return (
      <article
        className={`email-canvas-block ${selected === row.id ? "selected" : ""}`}
        key={row.id}
        onDragOver={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onDrop={(event) => drop(event, parentId, column, index)}
      >
        <div className="email-block-tools">
          <button
            type="button"
            draggable
            className="icon-button block-drag"
            aria-label={t("Drag block")}
            onDragStart={(event) => {
              event.stopPropagation();
              event.dataTransfer.setData("text/plain", row.id);
              event.dataTransfer.effectAllowed = "move";
            }}
          >
            <GripVertical size={14} />
          </button>
          <button
            type="button"
            className="email-block-select"
            onClick={() => setSelected(row.id)}
            aria-pressed={selected === row.id}
          >
            {t(row.type)}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t("Move block up")}
            disabled={index === 0}
            onClick={() => move(row.id, parentId, column, index - 1)}
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t("Move block down")}
            disabled={index === siblings.length - 1}
            onClick={() => move(row.id, parentId, column, index + 2)}
          >
            <ArrowDown size={13} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t("Duplicate block")}
            onClick={() => {
              const copy = duplicateEmailBlock(row);
              onChange({
                ...design,
                blocks: insertEmailBlock(
                  design.blocks,
                  copy,
                  parentId,
                  column,
                  index + 1,
                ),
              });
              setSelected(copy.id);
            }}
          >
            <Copy size={13} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t("Delete block")}
            onClick={() => {
              onChange({
                ...design,
                blocks: removeEmailBlock(design.blocks, row.id),
              });
              if (selected === row.id) setSelected("");
            }}
          >
            <Trash2 size={13} />
          </button>
        </div>
        {row.type === "Columns" ? (
          <div
            className="email-canvas-columns"
            style={{
              gridTemplateColumns: `repeat(${row.columns.length},minmax(0,1fr))`,
            }}
          >
            {row.columns.map((children, current) => (
              <div
                className="email-canvas-column"
                key={current}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) =>
                  drop(event, row.id, current, children.length)
                }
              >
                {children.map((child, childIndex) =>
                  blockView(child, childIndex, children, row.id, current),
                )}
                <button
                  type="button"
                  className="button small"
                  onClick={() => insert("Paragraph", row.id, current)}
                >
                  <Plus size={12} />
                  {t("Add content")}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div
            className="email-block-content"
            style={{
              textAlign: row.align,
              padding: row.padding,
              color: row.color,
              background: row.background || "transparent",
            }}
            onClick={() => setSelected(row.id)}
          >
            {row.type === "Heading" ? (
              <h2>{row.text}</h2>
            ) : row.type === "Divider" ? (
              <hr />
            ) : row.type === "Image" ? (
              row.src ? (
                <img src={row.src} alt={row.alt} />
              ) : (
                <div className="email-image-placeholder">
                  {t("Choose an image")}
                </div>
              )
            ) : row.type === "Button" ? (
              <span
                className="email-preview-button"
                style={{ background: row.color }}
              >
                {row.text}
              </span>
            ) : ["Social", "Menu"].includes(row.type) ? (
              <p>{row.text}</p>
            ) : (
              <div
                dangerouslySetInnerHTML={{
                  __html: sanitizeTemplateHtml(row.html),
                }}
              />
            )}
          </div>
        )}
      </article>
    );
  }
  return (
    <div className="email-builder">
      <aside className="email-palette">
        <div className="module-tabs">
          {["Content", "Blocks", "Body"].map((name) => (
            <button
              type="button"
              key={name}
              className={tab === name ? "active" : ""}
              onClick={() => setTab(name)}
            >
              {t(name)}
            </button>
          ))}
        </div>
        {tab === "Content" && (
          <div className="email-block-palette">
            {emailBlockTypes.map((type) => (
              <button
                className="email-palette-button"
                type="button"
                key={type}
                onClick={() => insert(type)}
              >
                <Plus size={17} />
                {t(type)}
              </button>
            ))}
          </div>
        )}
        {tab === "Blocks" && (
          <div className="email-block-presets">
            {[
              "Header and introduction",
              "Two-column content",
              "Call to action",
              "Footer with links",
            ].map((name, index) => (
              <button
                className="button"
                type="button"
                key={name}
                onClick={() => {
                  const types: EmailBlockType[][] = [
                    ["Heading", "Paragraph"],
                    ["Columns"],
                    ["Paragraph", "Button"],
                    ["Divider", "Social", "Menu"],
                  ];
                  const next = types[index].map((type) =>
                    createEmailBlock(type),
                  );
                  onChange({ ...design, blocks: [...design.blocks, ...next] });
                  setSelected(next[0].id);
                }}
              >
                {t(name)}
              </button>
            ))}
          </div>
        )}
        {tab === "Body" && (
          <div className="editor-property-fields">
            <Field label={t("Email width")}>
              <input
                type="number"
                min={320}
                max={900}
                value={design.width}
                onChange={(event) =>
                  onChange({
                    ...design,
                    width: Math.min(
                      900,
                      Math.max(320, Number(event.target.value)),
                    ),
                  })
                }
              />
            </Field>
            {(
              [
                ["background", "Page background"],
                ["contentBackground", "Content background"],
                ["color", "Text color"],
              ] as const
            ).map(([key, label]) => (
              <Field key={key} label={t(label)}>
                <input
                  type="color"
                  value={design[key]}
                  onChange={(event) =>
                    onChange({ ...design, [key]: event.target.value })
                  }
                />
              </Field>
            ))}
            <Field label={t("Font")}>
              <select
                value={design.fontFamily}
                onChange={(event) =>
                  onChange({ ...design, fontFamily: event.target.value })
                }
              >
                {templateFonts.map((font) => (
                  <option key={font}>{font}</option>
                ))}
              </select>
            </Field>
            <Field label={t("Font size")}>
              <input
                type="number"
                min={8}
                max={48}
                value={design.fontSize}
                onChange={(event) =>
                  onChange({
                    ...design,
                    fontSize: Math.min(
                      48,
                      Math.max(8, Number(event.target.value)),
                    ),
                  })
                }
              />
            </Field>
          </div>
        )}
      </aside>
      <div
        className="email-canvas-scroll"
        style={{ background: design.background }}
      >
        <div
          className="email-canvas"
          style={{
            maxWidth: design.width,
            background: design.contentBackground,
            color: design.color,
            fontFamily: design.fontFamily,
            fontSize: design.fontSize,
          }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => drop(event, null, 0, design.blocks.length)}
        >
          {design.blocks.map((row, index) =>
            blockView(row, index, design.blocks),
          )}
          <button
            className="email-add-content"
            type="button"
            onClick={() => {
              const next = createEmailBlock("Paragraph");
              onChange({ ...design, blocks: [...design.blocks, next] });
              setSelected(next.id);
            }}
          >
            <Plus size={18} />
            {t("Add content")}
          </button>
        </div>
      </div>
      <aside className="email-properties">
        <h3>{t(block?.type || "Content properties")}</h3>
        {block ? (
          <div className="editor-property-fields">
            {["Heading", "Button", "Social", "Menu"].includes(block.type) && (
              <Field label={t("Text")}>
                <textarea
                  rows={3}
                  value={block.text}
                  onChange={(event) =>
                    changeBlock({ text: event.target.value })
                  }
                />
              </Field>
            )}
            {["Paragraph", "HTML"].includes(block.type) &&
              (block.type === "HTML" ? (
                <Field label={t("HTML source")}>
                  <textarea
                    className="html-code"
                    rows={15}
                    value={block.html}
                    onChange={(event) =>
                      changeBlock({ html: event.target.value })
                    }
                  />
                </Field>
              ) : (
                <RichTextEditor
                  key={block.id}
                  compact
                  value={block.html}
                  defaultFont={design.fontFamily}
                  onChange={(html) => changeBlock({ html })}
                />
              ))}
            {["Button", "Social", "Menu"].includes(block.type) && (
              <Field
                label={t(
                  block.type === "Menu" ? "Links, one per line" : "Link URL",
                )}
              >
                <textarea
                  rows={2}
                  value={block.href}
                  onChange={(event) =>
                    changeBlock({ href: event.target.value })
                  }
                />
              </Field>
            )}
            {block.type === "Image" && (
              <>
                <Field label={t("Upload image")}>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      try {
                        changeBlock({
                          src: await readImage(file),
                          alt: file.name,
                        });
                        setError("");
                      } catch (e) {
                        setError(
                          e instanceof Error
                            ? e.message
                            : "Could not read the file.",
                        );
                      }
                    }}
                  />
                </Field>
                <Field label={t("Image description")}>
                  <input
                    value={block.alt}
                    onChange={(event) =>
                      changeBlock({ alt: event.target.value })
                    }
                  />
                </Field>
                <Field label={t("Link URL")}>
                  <input
                    value={block.href}
                    onChange={(event) =>
                      changeBlock({ href: event.target.value })
                    }
                  />
                </Field>
              </>
            )}
            {block.type === "Columns" && (
              <Field label={t("Columns")}>
                <select
                  value={block.columns.length}
                  onChange={(event) => {
                    const count = Number(event.target.value);
                    const columns = Array.from(
                      { length: count },
                      (_, index) => block.columns[index] || [],
                    );
                    if (count < block.columns.length)
                      columns[count - 1] = [
                        ...columns[count - 1],
                        ...block.columns.slice(count).flat(),
                      ];
                    changeBlock({ columns });
                  }}
                >
                  {[1, 2, 3].map((count) => (
                    <option key={count}>{count}</option>
                  ))}
                </select>
              </Field>
            )}
            <Field label={t("Text alignment")}>
              <select
                value={block.align}
                onChange={(event) =>
                  changeBlock({
                    align: event.target.value as EmailBlock["align"],
                  })
                }
              >
                {["left", "center", "right"].map((align) => (
                  <option key={align} value={align}>
                    {t(align)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Padding")}>
              <input
                type="range"
                min={0}
                max={64}
                value={block.padding}
                onChange={(event) =>
                  changeBlock({ padding: Number(event.target.value) })
                }
              />
              <output>{block.padding}px</output>
            </Field>
            <Field label={t("Text color")}>
              <input
                type="color"
                value={block.color}
                onChange={(event) => changeBlock({ color: event.target.value })}
              />
            </Field>
            <Field label={t("Background color")}>
              <input
                type="color"
                value={block.background || "#ffffff"}
                onChange={(event) =>
                  changeBlock({ background: event.target.value })
                }
              />
            </Field>
            <button
              className="button small"
              type="button"
              onClick={() => changeBlock({ background: "" })}
            >
              {t("Clear background")}
            </button>
          </div>
        ) : (
          <p className="empty-editor">
            {t("Select a block to edit its content and appearance.")}
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
      </aside>
      <span className="sr-only" role="status">
        {announcement}
      </span>
    </div>
  );
}
