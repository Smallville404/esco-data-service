/** Animated burnt-orange backdrop for dashboard hero cards */
export function DashboardHeroBackdrop() {
  return (
    <div className="dashboard-hero-bg" aria-hidden="true">
      <div className="dashboard-hero-gradient" />
      <span className="dashboard-hero-glow dashboard-hero-glow--a" />
      <span className="dashboard-hero-glow dashboard-hero-glow--b" />
      <span className="dashboard-hero-glow dashboard-hero-glow--c" />
    </div>
  );
}
