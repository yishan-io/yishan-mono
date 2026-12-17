package terminal

import "time"

// portLivenessInterval is how often the port scan loop checks that the
// processes holding the published ports are still alive. A program that exits
// on its own (no Ctrl+C, no session end, no output) sends no scan hint, so
// without this check its ports would stay listed.
const portLivenessInterval = 2 * time.Second

// rememberPublishedPortPIDs keeps the PIDs of the ports just published, for
// the liveness check. Call it with portSnapshotMu held.
func (m *Manager) rememberPublishedPortPIDs(ports []DetectedPort) {
	pids := make([]int, 0, len(ports))
	for _, port := range ports {
		if port.PID > 0 {
			pids = append(pids, port.PID)
		}
	}
	m.publishedPortPIDs = pids
}

// publishedPortOwnerGone reports whether a process holding a published port
// has exited. It checks nothing while no ports are published or while the
// ports control is switched off.
func (m *Manager) publishedPortOwnerGone() bool {
	if m.portScanOff.Load() {
		return false
	}
	m.portSnapshotMu.Lock()
	pids := m.publishedPortPIDs
	m.portSnapshotMu.Unlock()
	for _, pid := range pids {
		if !m.isProcessAlive(pid) {
			return true
		}
	}
	return false
}
