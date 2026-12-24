export { Button, buttonVariants } from './button';
// ⚠️ **开关／滑杆** —— 底座＝astryx（2026-12-25「桌宠可控面」那一刀）。
//    设置页的桌宠开关与两个滑杆走它们 ⇒ ⇒ 不手搓、不加依赖。
export { Switch } from './switch';
export { Slider } from './slider';
export { Input } from './input';
export { Textarea } from './textarea';
export { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
// ⚠️ 2026-12-17 菜单重建：原生 <select> 的**迁移适配层**（18 处调用点换装用）。
//    底下仍是组件库的 Select 原语 ⇒ ⇒ 不引第二套 UI 框架。
export { NativeSelect } from './native-select';
export { Label } from './label';
export { Badge, badgeVariants } from './badge';
export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from './card';
export { Separator } from './separator';
// ⚠️ 2026-11-28：`Skeleton` 原语已删（产品零调用——清理 shadcn 死件）。
//    将来要骨架屏用 astryx 的 Skeleton（见 tests/components/Loading.test.tsx）。
export { Progress } from './progress';
export { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from './dialog';
export { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from './alert-dialog';
export { Alert } from './alert';

export { Loading } from './loading';
export { EmptyState } from './empty-state';
export { StatusBadge } from './status-badge';
export { PriorityBadge } from './priority-badge';
export { Modal } from './modal';
// ⚠️ 菜单类浮层原语：**底座＝astryx**（2026-12-16 组件库统一那一刀；
//    2026-07-15 那一刀的 Radix 底座当时的理由「astryx 阴影是第二套真相源」
//    已被消掉 —— astryx 那三个阴影 token 现在是我们 elevation 令牌的别名）。
//    长相走 styles/menus.css 那把尺；阴影走浮层档 --shadow-overlay。
export { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuCheckboxItem, DropdownMenuRadioItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuGroup, DropdownMenuPortal, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuRadioGroup } from './dropdown-menu';
export { ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem, ContextMenuCheckboxItem, ContextMenuRadioItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuShortcut, ContextMenuGroup, ContextMenuPortal, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuRadioGroup } from './context-menu';