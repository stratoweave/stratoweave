export interface PaletteEntry {
  id: string;
  label: string;
  description?: string;
  /** Other texts that find it, as on its list page. */
  also?: string[];
  href: string;
  /** The "show all" row under a group that has more matches than it shows. */
  more?: boolean;
}

export interface PaletteGroup {
  category: string;
  entries: PaletteEntry[];
}
