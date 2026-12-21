// Mock data for the Cinema Ticket Page (pool: cinema-hall-1)

// Showtime = today at 7:30 PM (local time), stored as an ISO date-time string.
const showTime = new Date();
showTime.setHours(19, 30, 0, 0);

export const MOVIE_DATA = {
  title: "Interstellar Rush",
  subtitle: "Sci-Fi · Hindi / English · IMAX",
  // Leave empty to use the built-in gradient placeholder, or set an image URL.
  poster: "",
  trailerUrl: "https://www.youtube.com/embed/zSWdZVtXT7E",
  duration: "2h 49m",
  rating: "8.6 / 10",
  certification: "UA",
  showTime: showTime.toISOString(),
  description:
    "A crew of explorers travels through a wormhole in search of a new home for humanity, racing against time as every second changes what they leave behind.",
};

export const TICKET_TYPES = [
  {
    id: "recliner",
    name: "Recliner",
    description: "Back rows · extra legroom",
    price: 600,
  },
  {
    id: "gold",
    name: "Gold",
    description: "Middle rows · best view",
    price: 350,
  },
  {
    id: "silver",
    name: "Silver",
    description: "Front rows · standard",
    price: 200,
  },
];
