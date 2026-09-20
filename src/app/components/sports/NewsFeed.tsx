import React from 'react';
import { Link } from 'react-router';
import { Newspaper, ArrowRight, Loader2, Wifi, Radio, ExternalLink } from 'lucide-react';
import { useNews } from './useNewsHook';

const NewsFeed: React.FC = () => {
  const { articles, source, loading } = useNews();

  const sourceBadge = loading ? (
    <span className="flex items-center gap-1.5 px-2.5 py-1 bg-yellow-500/10 border border-yellow-500/20 rounded-full text-yellow-400">
      <Loader2 className="w-3 h-3 animate-spin" />
      Loading...
    </span>
  ) : source === 'espn-live' ? (
    <span className="flex items-center gap-1.5 px-2.5 py-1 bg-green-500/10 border border-green-500/20 rounded-full text-green-400">
      <Wifi className="w-3 h-3" />
      Live · ESPN
    </span>
  ) : (
    <span className="flex items-center gap-1.5 px-2.5 py-1 bg-accent/10 border border-accent/20 rounded-full text-accent">
      <Radio className="w-3 h-3" />
      Demo News
    </span>
  );

  return (
    <section className="py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Section header */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            <h2 className="section-title flex items-center gap-3 text-2xl text-foreground">
              <Newspaper className="w-6 h-6 text-accent" />
              Latest News
            </h2>
            <div className="flex items-center gap-2 text-xs">{sourceBadge}</div>
          </div>
          <p className="text-gray-500 text-sm">Breaking news and updates from the football world</p>
        </div>

        {/* Articles grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {articles.map((article) => {
            const hasExternal = Boolean(article.url);
            const readMoreTarget = hasExternal
              ? article.url!
              : `/sports-news#article-${article.id}`;

            const cardContent = (
              <>
                {/* Image */}
                <div className="relative h-48 overflow-hidden bg-gradient-to-br from-accent/20 to-accent-deep/20">
                  {article.image ? (
                    <img
                      src={article.image}
                      alt={article.title}
                      loading="lazy"
                      decoding="async"
                      width="800"
                      height="480"
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                      onError={(e) => {
                        e.currentTarget.src =
                          'https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=800';
                      }}
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-accent/20 to-accent-deep/20" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent" />
                  {hasExternal && (
                    <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/80 backdrop-blur">
                      ESPN <ExternalLink className="h-3 w-3" />
                    </span>
                  )}
                </div>

                {/* Content */}
                <div className="p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                      {article.league ?? article.category}
                    </span>
                    <span className="text-gray-700">|</span>
                    <span className="text-[10px] text-gray-500">{article.author}</span>
                  </div>

                  <h3 className="text-white font-bold text-base mb-2 line-clamp-2 group-hover:text-accent transition-colors">
                    {article.title}
                  </h3>

                  <p className="text-gray-400 text-sm mb-4 line-clamp-2">{article.excerpt}</p>

                  <div className="flex items-center justify-between pt-3 border-t border-white/5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-gray-600">{article.time}</span>
                      <span className="text-gray-700">•</span>
                      <span className="text-gray-600">{article.readTime}</span>
                    </div>
                    <span className="flex items-center gap-1 text-xs font-semibold text-accent transition-colors hover:underline">
                      Read More
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </>
            );

            const baseClass =
              'group block bg-surface border border-white/5 rounded-xl overflow-hidden hover:border-accent/20 hover:bg-surface-raised transition-all';

            return hasExternal ? (
              <a
                key={article.id}
                href={readMoreTarget}
                target="_blank"
                rel="noopener noreferrer"
                className={baseClass}
                aria-label={`Read "${article.title}" on ESPN`}
              >
                {cardContent}
              </a>
            ) : (
              <Link key={article.id} to={readMoreTarget} className={baseClass}>
                {cardContent}
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default NewsFeed;
