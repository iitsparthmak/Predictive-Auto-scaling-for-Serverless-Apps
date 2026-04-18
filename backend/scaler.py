"""
scaler.py
Auto-scaling logic + cost optimization engine.
Reads Prophet forecasts → decides instance counts → computes cost savings.
"""

import math
from dataclasses import dataclass, field
from typing import List, Optional
import logging

logger = logging.getLogger(__name__)

# ── Config ──────────────────────────────────────────────────────────────────
BUFFER_MODES = {
    "economy":     {"buffer": 1.10, "rate": 0.012, "label": "Economy"},
    "balanced":    {"buffer": 1.25, "rate": 0.018, "label": "Balanced"},
    "performance": {"buffer": 1.50, "rate": 0.026, "label": "Performance"},
}

COOLDOWN_TICKS = 3   # min ticks between scale decisions (prevents thrashing)


@dataclass
class ScaleEvent:
    tick: int
    direction: str        # "up" | "down" | "stable"
    from_instances: int
    to_instances: int
    traffic: int
    reason: str


@dataclass
class ScalerState:
    current_instances: int = 1
    total_cost: float = 0.0
    tick: int = 0
    last_scale_tick: int = -COOLDOWN_TICKS
    events: List[ScaleEvent] = field(default_factory=list)
    cost_history: List[float] = field(default_factory=list)
    instance_history: List[int] = field(default_factory=list)


class AutoScaler:
    def __init__(self, requests_per_instance: int = 100,
                 cost_per_instance_hr: float = 0.018,
                 mode: str = "balanced"):
        self.rpi = requests_per_instance
        self.base_rate = cost_per_instance_hr
        self.mode = mode
        self.state = ScalerState()

    def _get_cfg(self):
        return BUFFER_MODES.get(self.mode, BUFFER_MODES["balanced"])

    def decide(self, predicted_traffic: int) -> dict:
        """
        Core scaling decision.
        Returns: dict with instances, cost, direction, reason
        """
        cfg = self._get_cfg()
        needed = math.ceil((predicted_traffic * cfg["buffer"]) / self.rpi)
        needed = max(1, needed)

        prev = self.state.current_instances
        cooldown_ok = (self.state.tick - self.state.last_scale_tick) >= COOLDOWN_TICKS

        # Scale up immediately (no cooldown), scale down with cooldown
        if needed > prev:
            direction = "up"
            new_instances = needed
            reason = f"Predicted traffic {predicted_traffic} req/s needs {needed} pods"
        elif needed < prev and cooldown_ok:
            # Gradual scale-down (step by step to avoid aggressive removal)
            new_instances = max(needed, math.ceil(prev * 0.75))
            direction = "down" if new_instances < prev else "stable"
            reason = f"Traffic reducing, scaling down safely to {new_instances}"
        else:
            new_instances = prev
            direction = "stable"
            reason = "Within normal range, no change needed"

        cost_hr = new_instances * cfg["rate"]
        cost_tick = cost_hr / 3600

        # Record event
        if new_instances != prev:
            evt = ScaleEvent(
                tick=self.state.tick,
                direction=direction,
                from_instances=prev,
                to_instances=new_instances,
                traffic=predicted_traffic,
                reason=reason,
            )
            self.state.events = [evt] + self.state.events[:19]
            self.state.last_scale_tick = self.state.tick
            logger.info(f"⚡ Scale {direction.upper()}: {prev} → {new_instances} pods | {reason}")

        self.state.current_instances = new_instances
        self.state.total_cost += cost_tick
        self.state.cost_history.append(round(cost_hr, 5))
        self.state.instance_history.append(new_instances)
        self.state.tick += 1

        return {
            "instances": new_instances,
            "cost_per_hr": round(cost_hr, 4),
            "total_cost": round(self.state.total_cost, 6),
            "direction": direction,
            "reason": reason,
            "mode": self.mode,
        }

    def get_cost_savings(self, traffic: int) -> dict:
        """Compute savings vs naive max-provisioning."""
        cfg = self._get_cfg()
        naive_instances = math.ceil(traffic * 1.5 / self.rpi) + 5  # over-provisioned
        smart_instances = self.state.current_instances
        naive_cost = naive_instances * cfg["rate"]
        smart_cost = smart_instances * cfg["rate"]
        saved_pct = round((1 - smart_cost / max(naive_cost, 0.0001)) * 100, 1)
        return {
            "naive_instances": naive_instances,
            "smart_instances": smart_instances,
            "naive_cost_hr": round(naive_cost, 4),
            "smart_cost_hr": round(smart_cost, 4),
            "saved_percent": max(0, saved_pct),
        }

    def change_mode(self, mode: str):
        if mode in BUFFER_MODES:
            self.mode = mode
            logger.info(f"Mode changed to: {mode}")

    def get_events(self, limit: int = 10) -> List[dict]:
        return [
            {
                "tick": e.tick,
                "direction": e.direction,
                "from": e.from_instances,
                "to": e.to_instances,
                "traffic": e.traffic,
                "reason": e.reason,
            }
            for e in self.state.events[:limit]
        ]
