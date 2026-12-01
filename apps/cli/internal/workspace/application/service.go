package application

// Service orchestrates workspace close and retry until they move into service.
type Service struct{ deps Dependencies }

func New(deps Dependencies) *Service { return &Service{deps: deps} }
