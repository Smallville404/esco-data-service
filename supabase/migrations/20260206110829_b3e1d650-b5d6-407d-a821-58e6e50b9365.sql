-- Insert the new platform setting for agent dashboard welcome message
INSERT INTO platform_settings (key, value, description)
VALUES (
  'agent_dashboard_welcome_message',
  '"Here''s your latest performance overview."',
  'Custom welcome message displayed on agent dashboard hero card'
)
ON CONFLICT (key) DO NOTHING;