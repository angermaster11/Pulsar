import type { ReactNode } from "react";

const icon = (paths: ReactNode) =>
  function Icon({ size = 16 }: { size?: number }) {
    return (
      <svg
        width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      >
        {paths}
      </svg>
    );
  };

export const PulseIcon = icon(<path d="M2 13h5l2-3 3-7 3 17 2-7h5" />);
export const SearchIcon = icon(<><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>);
export const ChevronIcon = icon(<path d="m9 6 6 6-6 6" />);
export const BackIcon = icon(<path d="m15 6-6 6 6 6" />);
export const FolderIcon = icon(<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />);
export const NoteIcon = icon(<><path d="M6 3h8l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M14 3v5h5M8 13h7M8 17h5" /></>);
export const PdfIcon = icon(<><path d="M6 3h8l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M14 3v5h5" /><path d="M7.5 13.5h8.5v4H7.5z" fill="currentColor" /></>);
export const PptIcon = icon(<><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M12 16v4M8.5 20h7M8 12.5v-2M12 12.5V8M16 12.5V9.5" /></>);
export const UploadIcon = icon(<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />);
export const DownloadIcon = icon(<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />);
export const PlusIcon = icon(<path d="M12 6v12M6 12h12" />);
export const MinusIcon = icon(<path d="M6 12h12" />);
export const NewNoteIcon = icon(<><path d="M6 3h8l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M11.5 11v6M8.5 14h6" /></>);
export const NewFolderIcon = icon(<><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M12 10.5v5M9.5 13h5" /></>);
export const PenIcon = icon(<path d="m4 20 1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.5zM14 6.5l3 3" />);
export const NewWritingIcon = icon(<><path d="m3 20 1-4.5L14.5 5a2.1 2.1 0 0 1 3 3L7 18.5z" /><path d="M18 14v6M15 17h6" /></>);
export const EraserIcon = icon(<path d="m8.5 19-4.7-4.7a1.8 1.8 0 0 1 0-2.5l7.5-7.5a1.8 1.8 0 0 1 2.5 0l5.4 5.4a1.8 1.8 0 0 1 0 2.5L12.5 19zM7.5 8.5l7.5 7.5M8.5 19H20" />);
export const LassoIcon = icon(<><path d="M7.5 15.2C4.8 14.3 3 12.5 3 10.3 3 6.8 7 4 12 4s9 2.8 9 6.3-4 6.3-9 6.3c-.6 0-1.2 0-1.8-.1" strokeDasharray="3.4 2.6" /><path d="M8.8 18a1.9 1.9 0 1 0-1.9-1.9c0 1.7 1.4 2.4 1.1 4.9" /></>);
export const RectIcon = icon(<rect x="4" y="6" width="16" height="12" rx="1" />);
export const CircleIcon = icon(<circle cx="12" cy="12" r="8" />);
export const LineIcon = icon(<path d="M5 19 19 5" />);
export const ArrowIcon = icon(<path d="M5 19 19 5M10 5h9v9" />);
export const UndoIcon = icon(<path d="M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11H9" />);
export const RedoIcon = icon(<path d="m16 5 4 4-4 4M20 9H10a5.5 5.5 0 0 0 0 11h5" />);
export const FingerIcon = icon(<path d="M9 12.5V5.5a1.7 1.7 0 0 1 3.4 0v5l4.7 1a2.3 2.3 0 0 1 1.8 2.6l-.7 4.2A3 3 0 0 1 15.2 21h-3a4 4 0 0 1-3.2-1.6l-3.6-4.8a1.6 1.6 0 0 1 2.4-2.1z" />);
export const CopyIcon = icon(<><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>);
export const PasteIcon = icon(<><path d="M9 5H6.5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H15" /><rect x="9" y="3" width="6" height="4" rx="1" /></>);
export const TrashIcon = icon(<path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13M10 11v5M14 11v5" />);
export const FullScreenIcon = icon(<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />);
export const SmallScreenIcon = icon(<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />);
export const MoreIcon = icon(<path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="2.6" />);
export const ImageIcon = icon(<><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m4 18 5-5 4 4 3-3 4 4" /></>);
export const SmileIcon = icon(<><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" /></>);
export const LogoutIcon = icon(<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 16l-4-4 4-4M5 12h10" />);
export const SidebarIcon = icon(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></>);
export const BulletIcon = icon(<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />);
export const NumberIcon = icon(<path d="M10 6h10M10 12h10M10 18h10M4 4.5 5.5 4v5M3.8 15h2.7l-2.7 4h2.7" />);
export const QuoteIcon = icon(<path d="M5 5v14M10 8h9M10 12h9M10 16h6" />);
export const DividerIcon = icon(<path d="M4 12h16" />);
export const CodeIcon = icon(<path d="m8 7-5 5 5 5M16 7l5 5-5 5" />);
export const ProfileIcon = icon(<><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></>);
export const MicIcon = icon(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></>);
export const StopIcon = icon(<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />);
export const SendIcon = icon(<path d="M12 19V5M6 11l6-6 6 6" />);
export const SoundIcon = icon(<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />);
export const MutedIcon = icon(<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5" />);
export const NewChatIcon = icon(<><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.6-2.6A7.5 7.5 0 0 1 12.5 4" /><path d="M18 3v6M15 6h6" /></>);
export const PauseIcon = icon(<path d="M9 6v12M15 6v12" strokeWidth="2.6" />);
export const PlayIcon = icon(<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />);
export const ReplayIcon = icon(<path d="M5 12a7 7 0 1 0 2.3-5.2M5 4v4h4" />);
export const NextIcon = icon(<path d="M6 6v12l9-6zM18.5 6v12" />);
