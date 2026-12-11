package github

// Pass runs one pass now, without the pause between redeliveries.
func (c *CatchUp) Pass() {
	c.pause = 0
	c.pass()
}
