package store

import (
	"database/sql"

	"yishan/apps/cli/internal/agent/sidequestion"
)

// quoteColumns are a side question's quote as stored: all null without one,
// and the file columns null for a quote of the chat.
type quoteColumns struct {
	text, messageID, filePath, fileSide sql.NullString
	startLine, endLine                  sql.NullInt64
}

func toQuoteColumns(quote *sidequestion.Quote) quoteColumns {
	if quote == nil {
		return quoteColumns{}
	}
	columns := quoteColumns{
		text:      sql.NullString{String: quote.Text, Valid: true},
		messageID: sql.NullString{String: quote.MessageID, Valid: quote.MessageID != ""},
	}
	if file := quote.File; file != nil {
		columns.filePath = sql.NullString{String: file.Path, Valid: true}
		columns.fileSide = sql.NullString{String: string(file.Side), Valid: true}
		columns.startLine = sql.NullInt64{Int64: int64(file.StartLine), Valid: true}
		columns.endLine = sql.NullInt64{Int64: int64(file.EndLine), Valid: true}
	}
	return columns
}

func (columns quoteColumns) toQuote() *sidequestion.Quote {
	if !columns.text.Valid {
		return nil
	}
	quote := &sidequestion.Quote{Text: columns.text.String, MessageID: columns.messageID.String}
	if columns.filePath.Valid {
		quote.File = &sidequestion.QuoteFile{
			Path:      columns.filePath.String,
			Side:      sidequestion.Side(columns.fileSide.String),
			StartLine: int(columns.startLine.Int64),
			EndLine:   int(columns.endLine.Int64),
		}
	}
	return quote
}
