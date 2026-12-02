<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

/**
 * The nineteen states the weather sphere knows how to draw, each a set of WMO
 * codes. Only the KIND of sky comes from here — rain, snow, hail, a storm. How
 * hard it rains, how far one sees, how the wind leans the drops: those are read
 * from the numbers of the sample, continuously, never from the state.
 *
 * Severe thunderstorm (97) is its own state: Open-Meteo emits it, and the first
 * model of the canvas forgot it.
 */
enum SkyState: string
{
    case Clear = 'clear';
    case MainlyClear = 'mainly_clear';
    case PartlyCloudy = 'partly_cloudy';
    case Overcast = 'overcast';
    case Fog = 'fog';
    case RimeFog = 'rime_fog';
    case Drizzle = 'drizzle';
    case FreezingDrizzle = 'freezing_drizzle';
    case LightRain = 'light_rain';
    case Rain = 'rain';
    case FreezingRain = 'freezing_rain';
    case RainShowers = 'rain_showers';
    case LightSnow = 'light_snow';
    case Snow = 'snow';
    case SnowGrains = 'snow_grains';
    case SnowShowers = 'snow_showers';
    case Thunderstorm = 'thunderstorm';
    case ThunderstormWithHail = 'thunderstorm_hail';
    case SevereThunderstorm = 'severe_thunderstorm';

    public static function fromWmoCode(int $code): ?self
    {
        foreach (self::cases() as $state) {
            if (in_array($code, $state->wmoCodes(), true)) {
                return $state;
            }
        }

        return null;
    }

    /**
     * A code the table does not know still has a sky behind it: the cloud cover
     * says which of the four dry states it is closest to.
     */
    public static function fromCloudCover(float $fraction): self
    {
        return match (true) {
            $fraction < 0.15 => self::Clear,
            $fraction < 0.4 => self::MainlyClear,
            $fraction < 0.75 => self::PartlyCloudy,
            default => self::Overcast,
        };
    }

    /** @return list<int> */
    public function wmoCodes(): array
    {
        return match ($this) {
            self::Clear => [0],
            self::MainlyClear => [1],
            self::PartlyCloudy => [2],
            self::Overcast => [3],
            self::Fog => [45],
            self::RimeFog => [48],
            self::Drizzle => [51, 53, 55],
            self::FreezingDrizzle => [56, 57],
            self::LightRain => [61],
            self::Rain => [63, 65],
            self::FreezingRain => [66, 67],
            self::RainShowers => [80, 81, 82],
            self::LightSnow => [71],
            self::Snow => [73, 75],
            self::SnowGrains => [77],
            self::SnowShowers => [85, 86],
            self::Thunderstorm => [95],
            self::ThunderstormWithHail => [96, 99],
            self::SevereThunderstorm => [97],
        };
    }
}
