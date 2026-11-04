'use client';

import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';

interface InvoiceAgingTrackerProps {
  aging: {
    pendingInvoicesCount: number;
    pendingInvoicesTotal: number;
    overdueInvoicesCount: number;
    overdueInvoicesTotal: number;
  };
}

export function InvoiceAgingTracker({ aging }: InvoiceAgingTrackerProps) {
  const { 
    pendingInvoicesCount, 
    pendingInvoicesTotal, 
    overdueInvoicesCount, 
    overdueInvoicesTotal 
  } = aging;

  if (pendingInvoicesCount === 0) {
    return (
      <Card className="p-4 bg-card/50 border-dashed">
        <div className="flex items-center gap-3 text-muted-foreground">
          <CheckCircle2 className="h-5 w-5 text-green-500" />
          <p className="text-sm">אין חשבוניות פתוחות כרגע. עבודה טובה!</p>
        </div>
      </Card>
    );
  }

  return (
    <div dir="rtl" className="space-y-4">
      <Card className="p-4 overflow-hidden relative">
        <div className="flex justify-between items-start mb-4">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-500" />
              מעקב גבייה
            </h3>
            <p className="text-xs text-muted-foreground">חשבוניות פתוחות שממתינות לתשלום</p>
          </div>
          {overdueInvoicesCount > 0 && (
            <Badge variant="destructive" className="animate-pulse">
              {overdueInvoicesCount} בפיגור
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">סה&quot;כ פתוח</p>
            <p className="text-xl font-bold">₪{pendingInvoicesTotal.toLocaleString()}</p>
            <p className="text-[10px] text-muted-foreground">{pendingInvoicesCount} מסמכים</p>
          </div>
          
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">בפיגור (Overdue)</p>
            <p className={`text-xl font-bold ${overdueInvoicesCount > 0 ? 'text-destructive' : 'text-foreground'}`}>
              ₪{overdueInvoicesTotal.toLocaleString()}
            </p>
            <p className="text-[10px] text-muted-foreground">{overdueInvoicesCount} מסמכים</p>
          </div>
        </div>

        {overdueInvoicesCount > 0 && (
          <div className="mt-4 p-2 bg-destructive/10 rounded-md border border-destructive/20 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-destructive" />
            <p className="text-xs text-destructive font-medium">
              יש לך {overdueInvoicesCount} חשבוניות שעברו את מועד הפירעון. כדאי לשלוח תזכורת.
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
