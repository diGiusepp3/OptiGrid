import React, { useEffect, useRef } from 'react';
import { TabulatorFull } from 'tabulator-tables';
import 'tabulator-tables/dist/css/tabulator_simple.min.css';

export interface TabulatorGridProps<T extends Record<string, any>> {
  data: T[];
  columns: Record<string, any>[];
  columnsKey: string;
  onCellEdited?: (rowData: T, field: string, value: any) => void | Promise<void>;
  emptyMessage?: string;
}

export function TabulatorGrid<T extends Record<string, any>>({
  data,
  columns,
  columnsKey,
  onCellEdited,
  emptyMessage = 'Geen gegevens om weer te geven.',
}: TabulatorGridProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<TabulatorFull | null>(null);
  const onCellEditedRef = useRef(onCellEdited);
  onCellEditedRef.current = onCellEdited;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const table = new TabulatorFull(el, {
      data,
      columns,
      layout: 'fitColumns',
      responsiveLayout: 'collapse',
      pagination: true,
      paginationSize: 12,
      placeholder: emptyMessage,
      locale: 'nl-be',
      langs: {
        'nl-be': {
          pagination: {
            first: 'Eerste',
            first_title: 'Eerste pagina',
            last: 'Laatste',
            last_title: 'Laatste pagina',
            prev: 'Vorige',
            prev_title: 'Vorige pagina',
            next: 'Volgende',
            next_title: 'Volgende pagina',
            all: 'Alles',
          },
        },
      },
    });

    (table as any).on?.('cellEdited', (cell: any) => {
      if (onCellEditedRef.current) {
        onCellEditedRef.current(cell.getRow().getData(), cell.getField(), cell.getValue());
      }
    });

    instanceRef.current = table;

    return () => {
      try {
        table.destroy();
      } catch {
        // Ignore teardown race
      }
      instanceRef.current = null;
    };
  }, [columnsKey]);

  useEffect(() => {
    const table = instanceRef.current;
    if (!table) return;
    table.replaceData(data).catch(() => {});
  }, [data]);

  return (
    <div className="optigrid-tabulator w-full">
      <div ref={containerRef} />
    </div>
  );
}
