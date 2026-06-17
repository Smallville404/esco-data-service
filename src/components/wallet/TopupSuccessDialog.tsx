import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import Lottie from "lottie-react";
import successAnimation from "@/assets/sucess.json";

interface TopupSuccessDialogProps {
  open: boolean;
  onClose: () => void;
  amount: number;
}

export function TopupSuccessDialog({ open, onClose, amount }: TopupSuccessDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md text-center">
        <div className="flex flex-col items-center gap-4 py-4">
          <div className="w-32 h-32">
            <Lottie 
              animationData={successAnimation} 
              loop={false}
              autoplay={true}
            />
          </div>
          
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-green-600">
              Topup Successful!
            </h2>
            <p className="text-muted-foreground">
              Your wallet has been credited with
            </p>
            <p className="text-3xl font-bold text-primary">
              GHS {amount.toFixed(2)}
            </p>
          </div>
          
          <Button onClick={onClose} className="mt-4 w-full max-w-xs">
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
