// The icon of each accounting page, for the red bar: a group left unfolded shows its pages as icons when the mouse is away.
import {BadgeCheck,BadgePercent,Banknote,BookOpen,BookText,Boxes,Briefcase,Building,CalendarCheck,CalendarClock,CalendarRange,ChartColumn,ChartLine,ChartPie,CircleDollarSign,ClipboardCheck,Coins,FileClock,FileDown,FileMinus,FileSpreadsheet,FileText,Files,
 FolderTree,Gauge,GitCompareArrows,Hourglass,IdCard,Landmark,LayoutDashboard,Layers,ListTree,Lock,LockKeyhole,MapPinned,NotebookPen,Percent,PiggyBank,Receipt,ReceiptText,RefreshCw,Repeat,Scale,ScrollText,ShieldCheck,ShoppingBag,SlidersHorizontal,
 Table2,Target,TrendingUp,Truck,Undo2,UserRound,Users,Wallet,type LucideIcon} from 'lucide-react';
const ICONS:Record<string,LucideIcon>={dashboard:LayoutDashboard,
 'year:overview':CalendarClock,'year:board':CalendarRange,'year:contracts':ScrollText,'staff:expenses':Coins,'staff:papers':IdCard,'staff:leave':Hourglass,
 'sales:out_invoice':ReceiptText,'sales:customer_payment':Banknote,'sales:out_refund':Undo2,'sales:partners':Users,'sales:followups':FileClock,'sales:credit':Gauge,
 'purchases:in_invoice':Receipt,'purchases:vendor_payment':Wallet,'purchases:in_refund':FileMinus,'purchases:partners':Truck,'purchases:run':Layers,
 'bank:reconcile':GitCompareArrows,'bank:statements':FileSpreadsheet,'bank:cheques':FileText,'bank:transfer':Repeat,'bank:batches':Boxes,'bank:chequebooks':BookText,'bank:outside':MapPinned,
 'entries:moves':NotebookPen,'entries:recurring':RefreshCw,'entries:asset':Building,'entries:deferred_revenue':FileDown,'entries:deferred_expense':FileClock,
 'close:approvals':BadgeCheck,'close:periods':CalendarCheck,'close:locks':Lock,'close:yearend':LockKeyhole,'close:changes':ClipboardCheck,
 'setup:accounts':BookOpen,'setup:tree':FolderTree,'setup:centres':ListTree,'setup:journals':BookText,'setup:partners':Users,'setup:products':ShoppingBag,'setup:terms':CalendarRange,'setup:invoicing':SlidersHorizontal,
 'setup:taxes':Percent,'setup:currencies':CircleDollarSign,'setup:analytic':Target,'setup:budgets':PiggyBank,'setup:rules':ShieldCheck,
 'reports:trial':Scale,'reports:ledger':BookOpen,'reports:pl':TrendingUp,'reports:bs':Table2,'reports:summary':LayoutDashboard,'reports:partners':Users,'reports:aged_in':Hourglass,'reports:aged_out':FileClock,'reports:cash':Wallet,
 'reports:cases':Briefcase,'reports:journal':NotebookPen,'reports:taxes':BadgePercent,'reports:analytic':Target};
const REPORTS=[ChartPie,UserRound,Coins,Layers,Banknote,Hourglass,Landmark,FileText,ChartColumn,ChartLine];
export const bookIcon=(id:string,at=0):LucideIcon=>ICONS[id]||(id.startsWith('oreports')?REPORTS[at%REPORTS.length]:Files);
