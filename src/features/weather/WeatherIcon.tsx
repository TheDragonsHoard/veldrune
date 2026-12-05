import type { ReactNode } from 'react';
import {
    CloudIcon,
    FogIcon,
    IceIcon,
    MoonIcon,
    PartlyIcon,
    PartlyNightIcon,
    RainIcon,
    SnowIcon,
    StormIcon,
    SunIcon,
    WindIcon,
} from '../../components/icons';
import { weatherKind, type WeatherKind, type WeatherPeriod } from './weatherMath';

const ICONS: Record<WeatherKind, ReactNode> = {
    storm: <StormIcon />,
    snow: <SnowIcon />,
    ice: <IceIcon />,
    rain: <RainIcon />,
    fog: <FogIcon />,
    wind: <WindIcon />,
    cloud: <CloudIcon />,
    partly: <PartlyIcon />,
    clear: <SunIcon />,
};

/** The icon for a forecast period (night gets the moon), shared by every forecast view. */
export function WeatherIcon({ period }: { period: WeatherPeriod | null }) {
    if (!period) return null;
    const kind = weatherKind(period.shortForecast);
    if (!period.isDaytime && kind === 'clear') return <MoonIcon />;
    if (!period.isDaytime && kind === 'partly') return <PartlyNightIcon />;
    return ICONS[kind];
}
