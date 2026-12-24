# frozen_string_literal: true

require 'etc'
require 'fileutils'
require 'open3'

# Writes a resized WebP copy of every photo for each width in `responsive_images`
# (see _config.yml), e.g. foo.jpg -> foo-480.webp. The originals are never changed.
# _includes/image_source.html offers these copies to the browser.
#
# Needs libvips' `vipsthumbnail` (Debian/Ubuntu: libvips-tools, macOS: brew install vips).
module ResponsiveImages
  # A file already written to the site output, listed so Jekyll does not clean it up.
  class GeneratedFile < Jekyll::StaticFile
    def write(_dest)
      true
    end
  end

  class Generator < Jekyll::Generator
    safe true
    priority :lowest

    def generate(site)
      config = site.config['responsive_images'] || {}
      return unless config['enabled']

      jobs = Queue.new
      Dir[File.join(site.source, config['directory'], '**', '*')].sort.each do |source|
        next unless config['formats'].include?(File.extname(source).delete('.'))

        dir = File.dirname(source).delete_prefix(site.source)
        FileUtils.mkdir_p(File.join(site.dest, dir))
        config['widths'].each do |width|
          name = "#{File.basename(source, '.*')}-#{width}.webp"
          site.static_files << GeneratedFile.new(site, site.dest, dir, name)
          output = File.join(site.dest, dir, name)
          jobs << [source, output, width] unless fresh?(source, output)
        end
      end

      Jekyll.logger.info 'Photos:', "resizing #{jobs.size} image(s)"
      run(jobs, config['quality'])
    end

    private

    def fresh?(source, output)
      File.file?(output) && File.mtime(output) > File.mtime(source)
    end

    # A failed resize stops the build. Publishing without the copies would send
    # visitors the multi-megabyte originals.
    def run(jobs, quality)
      failures = Queue.new
      workers = Array.new(Etc.nprocessors) do
        Thread.new do
          until (job = next_job(jobs)).nil?
            error = resize(*job, quality)
            failures << "#{job[1]}: #{error}" if error
          end
        end
      end
      workers.each(&:join)
      return if failures.empty?

      raise Jekyll::Errors::FatalException, "Could not resize #{failures.size} photo(s). First: #{failures.pop}"
    end

    def next_job(jobs)
      jobs.pop(true)
    rescue ThreadError
      nil
    end

    # Returns an error message, or nil on success.
    def resize(source, output, width, quality)
      # "WIDTHx>" fits the width and never enlarges. The colour profile is kept
      # so wide-gamut photos look right; other metadata is dropped.
      log, status = Open3.capture2e('vipsthumbnail', source, '--size', "#{width}x>",
                                    '-o', "#{output}[Q=#{quality},keep=icc]")
      log unless status.success? && File.size?(output)
    rescue Errno::ENOENT
      'vipsthumbnail not found. Install libvips-tools (Debian/Ubuntu) or vips (Homebrew).'
    end
  end
end
