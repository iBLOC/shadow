export { Button, buttonVariants } from './button';
export { Input } from './input';
export { Textarea } from './textarea';
export { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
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