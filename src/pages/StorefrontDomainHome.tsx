import { STOREFRONT_HOST } from "@/lib/storefrontUrl";

export default function StorefrontDomainHome() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f5f5f9] px-4 text-center">
      <h1 className="text-2xl font-bold text-[#384551]">{STOREFRONT_HOST || "Store"}</h1>
      <p className="mt-2 max-w-sm text-sm text-[#697a8d]">
        Open your agent&apos;s store link to buy data bundles and more.
      </p>
    </div>
  );
}
