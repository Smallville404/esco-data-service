import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";

interface PushSubscriptionState {
  isSupported: boolean;
  isSubscribed: boolean;
  isLoading: boolean;
  permission: NotificationPermission | "default";
}

export function usePushNotifications() {
  const { user } = useAuth();
  const [state, setState] = useState<PushSubscriptionState>({
    isSupported: false,
    isSubscribed: false,
    isLoading: true,
    permission: "default",
  });

  // Check if push notifications are supported
  useEffect(() => {
    const isSupported = 
      "serviceWorker" in navigator && 
      "PushManager" in window &&
      "Notification" in window;
    
    setState(prev => ({
      ...prev,
      isSupported,
      permission: isSupported ? Notification.permission : "default",
    }));
  }, []);

  // Check existing subscription status
  useEffect(() => {
    const checkSubscription = async () => {
      if (!user || !state.isSupported) {
        setState(prev => ({ ...prev, isLoading: false }));
        return;
      }

      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await (registration as any).pushManager?.getSubscription();
        
        setState(prev => ({
          ...prev,
          isSubscribed: !!subscription,
          isLoading: false,
        }));
      } catch (error) {
        console.error("Failed to check push subscription:", error);
        setState(prev => ({ ...prev, isLoading: false }));
      }
    };

    checkSubscription();
  }, [user, state.isSupported]);

  const subscribe = useCallback(async () => {
    if (!user || !state.isSupported) return false;

    setState(prev => ({ ...prev, isLoading: true }));

    try {
      // Request notification permission
      const permission = await Notification.requestPermission();
      setState(prev => ({ ...prev, permission }));

      if (permission !== "granted") {
        toast({
          title: "Notifications Blocked",
          description: "Please enable notifications in your browser settings.",
          variant: "destructive",
        });
        return false;
      }

      // Get service worker registration
      const registration = await navigator.serviceWorker.ready;

      // Subscribe to push notifications
      // Note: In production, you'd use your own VAPID public key
      // Note: applicationServerKey requires VAPID key from backend secrets
      // For now, we'll try subscribing without it (browser will use default)
      const subscribeOptions: PushSubscriptionOptionsInit = {
        userVisibleOnly: true,
      };
      
      const subscription = await (registration as any).pushManager.subscribe(subscribeOptions);

      // Save subscription to database
      const subscriptionJSON = subscription.toJSON();
      
      const { error } = await supabase.from("push_subscriptions").upsert({
        user_id: user.id,
        endpoint: subscriptionJSON.endpoint!,
        p256dh: subscriptionJSON.keys?.p256dh || "",
        auth: subscriptionJSON.keys?.auth || "",
        user_agent: navigator.userAgent,
        is_active: true,
      }, {
        onConflict: "user_id,endpoint",
      });

      if (error) throw error;

      setState(prev => ({ ...prev, isSubscribed: true }));
      toast({
        title: "Notifications Enabled",
        description: "You'll receive push notifications for important updates.",
      });

      return true;
    } catch (error) {
      console.error("Failed to subscribe to push notifications:", error);
      toast({
        title: "Subscription Failed",
        description: "Could not enable push notifications. Please try again.",
        variant: "destructive",
      });
      return false;
    } finally {
      setState(prev => ({ ...prev, isLoading: false }));
    }
  }, [user, state.isSupported]);

  const unsubscribe = useCallback(async () => {
    if (!user || !state.isSupported) return false;

    setState(prev => ({ ...prev, isLoading: true }));

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await (registration as any).pushManager?.getSubscription();

      if (subscription) {
        await subscription.unsubscribe();

        // Remove from database
        await supabase
          .from("push_subscriptions")
          .delete()
          .eq("user_id", user.id)
          .eq("endpoint", subscription.endpoint);
      }

      setState(prev => ({ ...prev, isSubscribed: false }));
      toast({
        title: "Notifications Disabled",
        description: "You won't receive push notifications anymore.",
      });

      return true;
    } catch (error) {
      console.error("Failed to unsubscribe from push notifications:", error);
      toast({
        title: "Unsubscribe Failed",
        description: "Could not disable push notifications.",
        variant: "destructive",
      });
      return false;
    } finally {
      setState(prev => ({ ...prev, isLoading: false }));
    }
  }, [user, state.isSupported]);

  return {
    ...state,
    subscribe,
    unsubscribe,
  };
}
