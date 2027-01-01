"use client";

import { Extension, type Editor } from "@tiptap/core";
import { ReactRenderer } from "@tiptap/react";
import { Suggestion, type SuggestionProps } from "@tiptap/suggestion";
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { lastLanguage } from "@/lib/code-languages";
import {
  BulletIcon, CodeIcon, DividerIcon, ImageIcon, MicIcon, NumberIcon, PdfIcon, PptIcon, QuoteIcon, SoundIcon,
} from "./icons";

type Chain = ReturnType<Editor["chain"]>;
type Pick = "image" | "pdf" | "ppt" | "audio" | "voice";
type Command = {
  name: string;
  label: string;
  icon: ReactNode;
  /** Changes the block. */
  apply?: (chain: Chain) => Chain;
  /** Opens the file picker, or the microphone, instead. */
  pick?: Pick;
};

const COMMANDS: Command[] = [
  { name: "h1", label: "Heading 1", icon: "H1", apply: (c) => c.setHeading({ level: 1 }) },
  { name: "h2", label: "Heading 2", icon: "H2", apply: (c) => c.setHeading({ level: 2 }) },
  { name: "h3", label: "Heading 3", icon: "H3", apply: (c) => c.setHeading({ level: 3 }) },
  { name: "code", label: "Code block", icon: <CodeIcon />, apply: (c) => c.setCodeBlock({ language: lastLanguage() }) },
  { name: "image", label: "Image", icon: <ImageIcon />, pick: "image" },
  { name: "voice", label: "Voice note", icon: <MicIcon />, pick: "voice" },
  { name: "audio", label: "Audio file", icon: <SoundIcon />, pick: "audio" },
  { name: "pdf", label: "PDF", icon: <PdfIcon />, pick: "pdf" },
  { name: "ppt", label: "PowerPoint", icon: <PptIcon />, pick: "ppt" },
  { name: "bullet", label: "Bullet list", icon: <BulletIcon />, apply: (c) => c.toggleBulletList() },
  { name: "number", label: "Numbered list", icon: <NumberIcon />, apply: (c) => c.toggleOrderedList() },
  { name: "quote", label: "Quote", icon: <QuoteIcon />, apply: (c) => c.toggleBlockquote() },
  { name: "divider", label: "Divider", icon: <DividerIcon />, apply: (c) => c.setHorizontalRule() },
];

export const SlashCommands = Extension.create<{ onPick: (kind: Pick, at: number) => void }>({
  name: "slashCommands",
  addOptions: () => ({ onPick: () => {} }),
  addProseMirrorPlugins() {
    const { onPick } = this.options;
    return [
      Suggestion<Command, Command>({
        editor: this.editor,
        char: "/",
        allow: ({ editor }) => !editor.isActive("codeBlock"),
        items: ({ query }) => {
          const wanted = query.toLowerCase();
          return COMMANDS.filter(
            ({ name, label }) => name.startsWith(wanted) || label.toLowerCase().includes(wanted),
          );
        },
        command: ({ editor, range, props: command }) => {
          const chain = editor.chain().focus().deleteRange(range);
          (command.apply?.(chain) ?? chain).run();
          if (command.pick) onPick(command.pick, editor.state.selection.from);
        },
        render: () => {
          let menu: ReactRenderer<MenuHandle, MenuProps>;
          let unmount: (() => void) | undefined;
          return {
            onStart: (props) => {
              menu = new ReactRenderer(SlashMenu, { editor: props.editor, props });
              menu.element.classList.add("slash-anchor");
              unmount = props.mount(menu.element);
            },
            onUpdate: (props) => menu.updateProps(props),
            onKeyDown: ({ event }) => menu.ref?.onKeyDown(event) ?? false,
            onExit: () => {
              unmount?.();
              menu.destroy();
            },
          };
        },
      }),
    ];
  },
});

type MenuHandle = { onKeyDown: (event: KeyboardEvent) => boolean };
type MenuProps = SuggestionProps<Command, Command>;

function SlashMenu({ items, command, ref }: MenuProps & { ref?: Ref<MenuHandle> }) {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => setActive(0), [items]);
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  useImperativeHandle(ref, () => ({
    onKeyDown(event) {
      if (items.length === 0) return false;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActive((active + step + items.length) % items.length);
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        command(items[active] ?? items[0]);
        return true;
      }
      return false;
    },
  }));

  if (items.length === 0) return null;
  return (
    <div ref={list} className="popup slash-menu" role="listbox" aria-label="Commands">
      {items.map((item, index) => (
        <div
          key={item.name}
          role="option"
          aria-selected={index === active}
          className="popup-item"
          onMouseDown={(event) => event.preventDefault()}
          onMouseMove={() => setActive(index)}
          onClick={() => command(item)}
        >
          <span className="item-icon">{item.icon}</span>
          <span className="item-label">{item.label}</span>
          <span className="item-hint">/{item.name}</span>
        </div>
      ))}
    </div>
  );
}
