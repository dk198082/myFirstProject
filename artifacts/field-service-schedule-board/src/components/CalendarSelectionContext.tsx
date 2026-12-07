import { createContext, useContext, type MouseEvent, type KeyboardEvent } from "react";

export type CalendarSelectionController = {
  selectedKeys: ReadonlySet<string>;
  draggingKeys: ReadonlySet<string>;
  busy: boolean;
  click: (key: string, event: MouseEvent | KeyboardEvent, open?: () => void) => void;
  beginDrag: (key: string, day?: string, dayIndex?: number) => void;
};

export const CalendarSelectionContext = createContext<CalendarSelectionController | null>(null);
export const useCalendarSelection = () => useContext(CalendarSelectionContext);
