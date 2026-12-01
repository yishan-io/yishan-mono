package output

func inferRenderData(decoded any) RenderData {
	if rows, ok := decoded.([]any); ok {
		if mapped, ok := mapRows(rows); ok {
			return RenderData{Rows: mapped}
		}
	}

	if envelope, ok := decoded.(map[string]any); ok {
		if key, rows, ok := extractSingleArrayEnvelope(envelope); ok {
			if mapped, ok := mapRows(rows); ok {
				return RenderData{Title: key, Rows: mapped}
			}
		}
	}

	return RenderData{Object: decoded}
}

func mapRows(rows []any) ([]map[string]any, bool) {
	converted := make([]map[string]any, 0, len(rows))
	for _, row := range rows {
		object, ok := row.(map[string]any)
		if !ok {
			return nil, false
		}
		converted = append(converted, object)
	}

	return converted, true
}

func extractSingleArrayEnvelope(value map[string]any) (string, []any, bool) {
	if len(value) != 1 {
		return "", nil, false
	}

	for key, item := range value {
		rows, ok := item.([]any)
		if !ok {
			return "", nil, false
		}
		return key, rows, true
	}

	return "", nil, false
}
