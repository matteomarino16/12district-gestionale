import {
  MailIcon,
  UsersIcon,
  BarcodeIcon,
  BoxesIcon,
  FileSpreadsheetIcon,
  Grid3X3Icon,
  HistoryIcon,
  LayoutDashboardIcon,
  PackagePlusIcon,
  ReceiptIcon,
  SettingsIcon,
  StoreIcon,
  ShirtIcon,
  ShoppingCartIcon,
  TagIcon,
  TruckIcon,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboardIcon },
  { href: "/cassa", label: "Cassa", icon: ShoppingCartIcon },
  { href: "/vendite", label: "Storico vendite", icon: HistoryIcon },
  { href: "/shopify", label: "Shopify", icon: StoreIcon },
  { href: "/ordini-online", label: "Ordini online", icon: ReceiptIcon },
  { href: "/clienti", label: "Clienti", icon: UsersIcon },
  { href: "/newsletter", label: "Newsletter", icon: MailIcon },
  { href: "/articoli", label: "Articoli", icon: ShirtIcon },
  { href: "/tabella", label: "Tabella incrociata", icon: Grid3X3Icon },
  { href: "/inventario", label: "Inventario", icon: BoxesIcon },
  { href: "/carico", label: "Carico magazzino", icon: PackagePlusIcon },
  { href: "/estrapola-prodotti", label: "Estrapola prodotti", icon: FileSpreadsheetIcon },
  { href: "/etichette", label: "Etichette", icon: TagIcon },
  { href: "/cerca", label: "Verifica barcode", icon: BarcodeIcon },
  { href: "/fornitori", label: "Fornitori", icon: TruckIcon },
];

export const NAV_FOOTER: NavItem[] = [{ href: "/impostazioni", label: "Impostazioni", icon: SettingsIcon }];

export const MOBILE_TABS: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboardIcon },
  { href: "/cassa", label: "Cassa", icon: ShoppingCartIcon },
  { href: "/cerca", label: "Scansiona", icon: BarcodeIcon },
  { href: "/articoli", label: "Articoli", icon: ShirtIcon },
  { href: "/vendite", label: "Vendite", icon: HistoryIcon },
];
