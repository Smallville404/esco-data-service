import type { QuickPlanOption } from "./quickStorefrontTypes";

interface StorefrontPlanGridProps {
  plans: QuickPlanOption[];
  selectedPlanId: string;
  onPlanSelect: (planId: string) => void;
  networkLogo?: string;
  networkName: string;
}

function getSizeLabel(plan: QuickPlanOption): string {
  const item = plan.planItem as { plan?: { size_gb?: number } } | null | undefined;
  if (item?.plan?.size_gb != null) {
    return `${Number(item.plan.size_gb)} GB`;
  }
  const gbMatch = plan.label.match(/^([\d.]+)\s*GB/i);
  if (gbMatch) return `${gbMatch[1]} GB`;
  return plan.label.split("(")[0]?.trim() || plan.label;
}

export function StorefrontPlanGrid({
  plans,
  selectedPlanId,
  onPlanSelect,
  networkLogo,
  networkName,
}: StorefrontPlanGridProps) {
  if (plans.length === 0) {
    return (
      <p className="storefront-plan-grid-empty">No packages available for this network.</p>
    );
  }

  return (
    <div className="storefront-plan-grid" role="listbox" aria-label="Choose data package">
      <div className="storefront-plan-grid__header">
        <span className="storefront-plan-grid__title">Choose Data Package</span>
        <span className="storefront-plan-grid__subtitle">{networkName} packages</span>
      </div>
      <div className="storefront-plan-grid__items">
        {plans.map((plan) => {
          const isSelected = selectedPlanId === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={`storefront-plan-card${isSelected ? " is-selected" : ""}`}
              onClick={() => onPlanSelect(plan.id)}
            >
              <div className="storefront-plan-card__icon">
                {networkLogo ? (
                  <img src={networkLogo} alt="" />
                ) : (
                  <span className="storefront-plan-card__icon-fallback">{networkName.slice(0, 1)}</span>
                )}
              </div>
              <div className="storefront-plan-card__body">
                <p className="storefront-plan-card__size">{getSizeLabel(plan)}</p>
                <p className="storefront-plan-card__price">GHS {Number(plan.price).toFixed(2)}</p>
              </div>
              {isSelected ? <span className="storefront-plan-card__dot" aria-hidden /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
