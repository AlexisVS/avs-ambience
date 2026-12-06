<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

use RuntimeException;

/** The place service did not answer: not the same thing as a name that matches nothing. */
final class PlaceSearchUnavailable extends RuntimeException {}
