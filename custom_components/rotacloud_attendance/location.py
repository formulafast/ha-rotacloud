"""Short-lived device position; never retained in attendance entities or sessions."""
from dataclasses import dataclass
import math

MAX_LOCATION_AGE = 60
MAX_CLOCK_SKEW = 5


@dataclass(frozen=True, slots=True, repr=False)
class DeviceLocation:
    lat: float
    lng: float
    accuracy: float
    timestamp: float

    @classmethod
    def from_payload(cls, value, now):
        if not isinstance(value, dict) or set(value) != {'lat', 'lng', 'accuracy', 'timestamp'}:
            raise ValueError('Device location is required')
        try:
            valid = all(type(value[k]) in (int, float) and math.isfinite(value[k]) for k in value)
        except OverflowError:
            valid = False
        if not valid:
            raise ValueError('Invalid device location')
        result = cls(**{key: float(number) for key, number in value.items()})
        if not -90 <= result.lat <= 90 or not -180 <= result.lng <= 180 or result.accuracy < 0:
            raise ValueError('Invalid device location')
        result.check_fresh(now)
        return result

    def check_fresh(self, now):
        if not -MAX_CLOCK_SKEW <= now - self.timestamp <= MAX_LOCATION_AGE:
            raise ValueError('Device location is out of date')

    def payload(self):
        return {'lat': self.lat, 'lng': self.lng, 'accuracy': self.accuracy}

    def matches(self, value):
        # RotaCloud may round coordinates; a ~0.1m tolerance is well below its
        # smallest 50m geofence. The real reported accuracy is never reduced.
        return (isinstance(value, dict)
                and all(type(value.get(k)) in (int, float) and math.isfinite(value[k]) for k in ('lat', 'lng', 'accuracy'))
                and abs(value['lat'] - self.lat) <= 0.000001
                and abs(value['lng'] - self.lng) <= 0.000001
                and abs(value['accuracy'] - self.accuracy) <= 0.01)
