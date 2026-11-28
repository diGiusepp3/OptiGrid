declare module 'tabulator-tables' {
  export class TabulatorFull {
    constructor(element: HTMLElement | string, options?: Record<string, any>);
    destroy(): void;
    replaceData(data: any[]): Promise<void>;
    setData(data: any[]): Promise<void>;
    redraw(force?: boolean): void;
  }
  export const Tabulator: typeof TabulatorFull;
  export default TabulatorFull;
}
