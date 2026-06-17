UPDATE external_api_providers 
SET 
  status_response_status_path = 'order_items.0.status',
  status_response_completed_values = ARRAY['completed', 'success', 'delivered'],
  status_response_failed_values = ARRAY['failed', 'cancelled', 'rejected']
WHERE slug = 'brosoleen';