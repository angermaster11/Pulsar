"use client";

import { useRef, useState } from "react";
import { useCloseOutside } from "./use-close-outside";

const EMOJI = [
  ..."📓📔📕📗📘📙📚📖📝🗒📄📑🔖📌📎✏🖊🖍📐📏",
  ..."🧠💡🎓🏫🔬🔭🧪🧬⚗🧮📊📈🌍🌎🗺🏛⚖💼💰🩺",
  ..."💻⌨🖥📱💾🔌🔋🤖⚙🔧🔨🧩🔒🔑🌐📡🛰🚀🐍☕",
  ..."⭐🌟✨⚡🔥💧🌱🌳🌙☀🌈❄🎯🏆🥇⏰⏳📅✅❓",
  ..."❗💬🎧🎵🎨🎬📷🎮♟🎲🏃🧘🍎🥑🏠✈❤💜💙💚",
];
const isEmoji = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

/** The first emoji in what was typed, as one visible character. */
function firstEmoji(text: string) {
  const parts = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
  for (const { segment } of parts) if (isEmoji.test(segment)) return segment;
  return null;
}

export function EmojiPicker({
  hasIcon, onPick, onClose,
}: {
  hasIcon: boolean;
  onPick: (icon: string | null) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");

  useCloseOutside(ref, onClose);

  return (
    <div
      ref={ref}
      className="popup emoji-picker"
      role="dialog"
      aria-label="Choose an icon"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
    >
      <div className="emoji-head">
        <input
          autoFocus
          aria-label="Type or paste any emoji"
          placeholder="Type or paste any emoji"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            const emoji = firstEmoji(event.target.value);
            if (emoji) onPick(emoji);
          }}
        />
        {hasIcon && <button className="button button-small" onClick={() => onPick(null)}>Remove</button>}
      </div>
      <div className="emoji-grid">
        {EMOJI.map((emoji) => (
          // U+FE0F asks for the colour version of symbols such as ✏.
          <button key={emoji} onClick={() => onPick(`${emoji}\uFE0F`)}>{`${emoji}\uFE0F`}</button>
        ))}
      </div>
    </div>
  );
}
