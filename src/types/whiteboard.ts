export type BackgroundTheme = "white" | "grid" | "ruled" | "chalkboard";

export type WhiteboardTool =
  | "select"
  | "pen"
  | "highlighter"
  | "eraser"
  | "line"
  | "arrow"
  | "rect"
  | "circle"
  | "triangle"
  | "sticky"
  | "text";

export interface Point {
  x: number;
  y: number;
}

export type WhiteboardElement =
  | { id: string; type: "pen" | "highlighter"; points: Point[]; color: string; width: number }
  | { id: string; type: "line" | "arrow"; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | { id: string; type: "rect" | "triangle"; x: number; y: number; w: number; h: number; stroke: string; fill: string; width: number }
  | { id: string; type: "circle"; x: number; y: number; rx: number; ry: number; stroke: string; fill: string; width: number }
  | { id: string; type: "sticky"; x: number; y: number; w: number; h: number; fill: string; color: string; text: string }
  | { id: string; type: "text"; x: number; y: number; text: string; color: string; fontSize: number };

export type WhiteboardAction =
  | { id: string; type: "ADD_ELEMENT"; element: WhiteboardElement; sender: string }
  | { id: string; type: "UNDO"; sender: string }
  | { id: string; type: "REDO"; element?: WhiteboardElement; sender: string }
  | { id: string; type: "CLEAR"; sender: string }
  | { id: string; type: "THEME_CHANGE"; theme: BackgroundTheme; sender: string }
  | { id: string; type: "COLLAB_CHANGE"; collaborative: boolean; sender: string }
  | { id: string; type: "SYNC_REQUEST"; sender: string }
  | {
      id: string;
      type: "SYNC_RESPONSE";
      elements: WhiteboardElement[];
      theme: BackgroundTheme;
      collaborative: boolean;
      sender: string;
    };
