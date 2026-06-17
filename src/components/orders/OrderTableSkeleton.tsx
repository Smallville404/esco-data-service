import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface OrderTableSkeletonProps {
  rows?: number;
}

export function OrderTableSkeleton({ rows = 10 }: OrderTableSkeletonProps) {
  return (
    <div className="orders-table-card orders-mgmt-table">
      <div className="orders-table-toolbar">
        <div className="space-y-2">
          <Skeleton className="h-5 w-28 rounded-md" />
          <Skeleton className="h-3 w-48 rounded-md" />
        </div>
        <Skeleton className="h-9 w-24 rounded-lg" />
      </div>
      <div className="orders-table-body">
        <div className="orders-table-scroll">
          <table className="orders-mgmt-datatable">
            <thead>
              <tr>
                {Array.from({ length: 10 }).map((_, i) => (
                  <th key={i} className="orders-th px-4 py-3">
                    <Skeleton className="h-3 w-16 rounded" />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: rows }).map((_, index) => (
                <tr key={index} className={cn("orders-tr", index % 2 === 1 && "is-alt")}>
                  <td className="orders-td orders-td--check">
                    <Skeleton className="h-4 w-4 rounded" />
                  </td>
                  <td className="orders-td">
                    <Skeleton className="h-4 w-20 rounded" />
                    <Skeleton className="mt-1.5 h-5 w-24 rounded-full" />
                  </td>
                  <td className="orders-td">
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-10 w-10 rounded-full shrink-0" />
                      <div className="space-y-1.5 flex-1">
                        <Skeleton className="h-4 w-28 rounded" />
                        <Skeleton className="h-3 w-36 rounded" />
                      </div>
                    </div>
                  </td>
                  <td className="orders-td">
                    <Skeleton className="h-4 w-24 rounded" />
                  </td>
                  <td className="orders-td">
                    <Skeleton className="h-7 w-24 rounded-md" />
                  </td>
                  <td className="orders-td">
                    <Skeleton className="h-7 w-20 rounded-full" />
                  </td>
                  <td className="orders-td">
                    <Skeleton className="h-6 w-20 rounded-md" />
                  </td>
                  <td className="orders-td">
                    <Skeleton className="h-4 w-24 rounded" />
                    <Skeleton className="mt-1 h-3 w-20 rounded" />
                  </td>
                  <td className="orders-td">
                    <Skeleton className="h-4 w-16 rounded ml-auto" />
                  </td>
                  <td className="orders-td">
                    <Skeleton className="h-9 w-9 rounded-lg ml-auto" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
