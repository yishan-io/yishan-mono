package task

// The tools' input schemas, the same as pi-task's (typebox) schemas.
const (
	idSchema          = `{"type": "string", "minLength": 1}`
	titleSchema       = `{"type": "string", "minLength": 1, "maxLength": 200}`
	descriptionSchema = `{"type": "string", "minLength": 1, "maxLength": 10000}`
	contentSchema     = `{"type": "string", "minLength": 1, "maxLength": 50000}`
	prioritySchema    = `{"type": "string", "enum": ["low", "medium", "high"]}`
	tagsSchema        = `{"type": "array", "maxItems": 12, ` +
		`"items": {"type": "string", "minLength": 1, "maxLength": 64}}`
	listStatusSchema = `{"type": "string", "enum": ["new", "progressing", "done", "cancelled"]}`
	statusesSchema   = `{"anyOf": [` + listStatusSchema + `, {"type": "array", "minItems": 1, "maxItems": 4, ` +
		`"items": ` + listStatusSchema + `}]}`
)

func object(required string, properties string) string {
	return `{"type": "object", "additionalProperties": false, "required": [` + required + `], ` +
		`"properties": {` + properties + `}}`
}

var (
	startSchema = object(`"title"`, `"title": `+titleSchema+`, "description": `+descriptionSchema+
		`, "goal": `+descriptionSchema+`, "context": `+descriptionSchema+
		`, "acceptanceCriteria": {"type": "array", "maxItems": 50, `+
		`"items": {"type": "string", "minLength": 1, "maxLength": 2000}}`+
		`, "priority": `+prioritySchema+`, "tags": `+tagsSchema+`, "workspaceId": `+idSchema)
	linkSchema = object(`"id", "workspaceId"`, `"id": `+idSchema+`, "workspaceId": `+idSchema)
	listFields = `"status": ` + statusesSchema + `, "priority": ` + prioritySchema + `, "workspaceId": ` + idSchema +
		`, "tags": ` + tagsSchema
	listSchema   = object(``, listFields)
	searchSchema = object(`"query"`, `"query": `+descriptionSchema+`, `+listFields)
	updateSchema = object(`"id"`, `"id": `+idSchema+`, "title": `+titleSchema+
		`, "description": {"type": "string", "minLength": 0, "maxLength": 10000}`+
		`, "status": {"type": "string", "enum": ["new", "progressing", "cancelled"]}`+
		`, "priority": `+prioritySchema+`, "tags": `+tagsSchema)
	writeSchema = object(`"id", "document", "content"`, `"id": `+idSchema+
		`, "document": {"type": "string", "enum": ["notes", "plan", "outcome"]}, "content": `+contentSchema)
	appendSchema   = object(`"id", "content"`, `"id": `+idSchema+`, "content": `+contentSchema)
	finishSchema   = object(`"id", "outcome"`, `"id": `+idSchema+`, "outcome": `+contentSchema)
	templateSchema = object(``, ``)
	readSchema     = object(`"id"`, `"id": `+idSchema+
		`, "document": {"type": "string", "enum": ["task", "notes", "plan", "outcome"]}`)
)
