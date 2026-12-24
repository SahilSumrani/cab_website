-- Retain the quoted route for the authorized tracking screen; no new route API call.
ALTER TABLE quotes ADD COLUMN encoded_polyline text;
