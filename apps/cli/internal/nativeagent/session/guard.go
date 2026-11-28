package session

import "errors"

// recoverInto turns a panic in the calling function into a *PanicError stored
// in *err. It only covers the calling goroutine: a panic on a goroutine the
// SDK starts itself still terminates the process.
func recoverInto(err *error, op string) {
	if value := recover(); value != nil {
		*err = &PanicError{Op: op, Value: value}
	}
}

// guard runs fn and converts a panic into a *PanicError.
func guard(op string, fn func() error) (err error) {
	defer recoverInto(&err, op)
	return fn()
}

// asPanic returns err as a *PanicError when it is one, else nil.
func asPanic(err error) *PanicError {
	var panicErr *PanicError
	if errors.As(err, &panicErr) {
		return panicErr
	}
	return nil
}
