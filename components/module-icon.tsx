import {
  BellRing,
  BookOpen,
  Cable,
  Calculator,
  CalendarDays,
  CarFront,
  ChartColumn,
  ChartNoAxesCombined,
  ClipboardCheck,
  Contact,
  CreditCard,
  Files,
  FileText,
  History,
  Home,
  Lightbulb,
  Megaphone,
  MessagesSquare,
  Package,
  PanelLeft,
  Settings,
  Star,
  Timer,
  Truck,
  UserRound,
  Users,
  Wallet,
  Wrench,
  ScanLine,
} from "lucide-react";

const icons = {
  BellRing,
  BookOpen,
  Cable,
  Calculator,
  CalendarDays,
  CarFront,
  ChartColumn,
  ChartNoAxesCombined,
  ClipboardCheck,
  Contact,
  CreditCard,
  Files,
  FileText,
  History,
  Home,
  Lightbulb,
  Megaphone,
  MessagesSquare,
  Package,
  PanelLeft,
  Settings,
  Star,
  Timer,
  Truck,
  UserRound,
  Users,
  Wallet,
  Wrench,
  ScanLine,
};

export function ModuleIcon({
  name,
  size = 20,
}: {
  name: string;
  size?: number;
}) {
  const Icon = icons[name as keyof typeof icons] ?? Files;
  return <Icon size={size} strokeWidth={1.65} />;
}
