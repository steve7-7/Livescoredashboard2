import React from 'react';
import { Clock, Loader2, Database, Wifi, Radio } from 'lucide-react';
import { Sport } from '@/app/data/sportsData';
import { useUpcomingMatches } from './UpcomingMatchesHook';

interface UpcomingMatchesProps {
  activeSport: Sport;
}

const UpcomingMatches: React.FC<UpcomingMatchesProps> = ({ activeSport }) => {
  const { matches, source, loading } = useUpcomingMatches();

  const filteredMatches = activeSport === 'all'
    ? matches
    : matches.filter(m => m.sport === activeSport);

  return (
    <section id="upcoming" className="py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Section header */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-2xl font-bold text-white flex items-center gap-3">
              <Clock className="w-6 h-6 text-[#00d4ff]" />
              Upcoming Matches
            </h2>
            <div className="flex items-center gap-2 text-xs">
              {loading ? (
                <span className="flex items-center gap-1.5 px-2.5 py-1 bg-yellow-500/10 border border-yellow-500/20 rounded-full text-yellow-400">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Loading...
                </span>
              ) : source === 'api-upcoming' ? (
                <span className="flex items-center gap-1.5 px-2.5 py-1 bg-green-500/10 border border-green-500/20 rounded-full text-green-400">
                  <Wifi className="w-3 h-3" />
                  Live API Data
                </span>
              ) : (
                <span className="flex items-center gap-1.5 px-2.5 py-1 bg-[#00d4ff]/10 border border-[#00d4ff]/20 rounded-full text-[#00d4ff]">
                  <Radio className="w-3 h-3" />
                  Demo Data
                </span>
              )}
            </div>
          </div>
          <p className="text-gray-500 text-sm">{filteredMatches.length} matches scheduled</p>
        </div>

        {/* Matches list */}
        {filteredMatches.length > 0 ? (
          <div className="space-y-3">
            {filteredMatches.map((match) => (
              <div
                key={match.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-[#161b22] border border-white/5 rounded-xl hover:border-white/20 hover:bg-[#1c2333] transition-all"
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    {match.leagueLogo && (
                      <img
                        src={match.leagueLogo}
                        alt={match.league}
                        className="w-4 h-4 object-contain"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    )}
                    {match.countryLogo && (
                      <img
                        src={match.countryLogo}
                        alt="Country"
                        className="w-4 h-4 object-contain"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    )}
                    <p className="text-xs text-gray-500 uppercase tracking-wider">{match.league} • {match.sport}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    {/* Home Team */}
                    <div className="flex items-center gap-2">
                      {match.homeLogo ? (
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/5 border border-white/10 overflow-hidden flex-shrink-0">
                          <img
                            src={match.homeLogo}
                            alt={match.homeTeam}
                            className="w-7 h-7 object-contain"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                              const parent = e.currentTarget.parentElement;
                              if (parent && match.homeColor) {
                                parent.style.backgroundColor = match.homeColor;
                                parent.innerHTML = `<span class="text-white text-[10px] font-black">${match.homeAbbr}</span>`;
                              }
                            }}
                          />
                        </div>
                      ) : match.homeColor ? (
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-[10px] font-black flex-shrink-0"
                          style={{ backgroundColor: match.homeColor }}
                        >
                          {match.homeAbbr}
                        </div>
                      ) : null}
                      <div>
                        <p className="text-white font-semibold text-sm">{match.homeTeam}</p>
                        <p className="text-gray-500 text-xs">{match.homeAbbr}</p>
                      </div>
                    </div>

                    <span className="text-gray-600 text-xs font-semibold">vs</span>

                    {/* Away Team */}
                    <div className="flex items-center gap-2">
                      {match.awayLogo ? (
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/5 border border-white/10 overflow-hidden flex-shrink-0">
                          <img
                            src={match.awayLogo}
                            alt={match.awayTeam}
                            className="w-7 h-7 object-contain"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                              const parent = e.currentTarget.parentElement;
                              if (parent && match.awayColor) {
                                parent.style.backgroundColor = match.awayColor;
                                parent.innerHTML = `<span class="text-white text-[10px] font-black">${match.awayAbbr}</span>`;
                              }
                            }}
                          />
                        </div>
                      ) : match.awayColor ? (
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-[10px] font-black flex-shrink-0"
                          style={{ backgroundColor: match.awayColor }}
                        >
                          {match.awayAbbr}
                        </div>
                      ) : null}
                      <div>
                        <p className="text-white font-semibold text-sm">{match.awayTeam}</p>
                        <p className="text-gray-500 text-xs">{match.awayAbbr}</p>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="text-right sm:text-right">
                  <p className="text-[#00d4ff] font-mono font-semibold text-sm">{match.scheduledTime}</p>
                  <button className="mt-2 px-3 py-1.5 text-xs font-semibold bg-white/5 text-gray-400 rounded-lg hover:bg-white/10 transition-all">
                    Set Reminder
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-12">
            <Clock className="w-12 h-12 text-gray-600 mx-auto mb-4" />
            <p className="text-gray-400 font-medium">No upcoming matches</p>
          </div>
        )}
      </div>
    </section>
  );
};

export default UpcomingMatches;
